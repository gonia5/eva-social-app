import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useEva } from '../context/EvaContext';
import { OtpCodeInput } from './OtpCodeInput';
import {
  getSupabaseClient,
  saveStoredSessionUser,
  purgeStaleUserCachesForSession,
} from '../lib/supabase';
import { ensureProfile, ensureProfileRowIfMissing } from '../lib/profileSync';
import { markWelcomeIntroPendingForNewUser } from '../lib/welcomeIntro';
import { markThemePromptPendingForNewUser } from '../lib/themePrompt';
import {
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  X,
  Check,
  CheckCircle2,
  ArrowRight,
  User,
  AtSign,
  Mail,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { EvaUser } from '../types';

const PLANET_LOGO_PATH =
  '/assets/aistudio/file_00000000c41482129fb7fc046237b333_f7597b7a.png';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9._]{3,20}$/;

const GoogleIcon: React.FC = () => (
  <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
    />
  </svg>
);

const GLASS_INPUT_WRAPPER =
  'group relative flex items-center h-[52px] w-full rounded-2xl bg-white/[0.04] border border-white/[0.08] px-4 transition-all duration-200 focus-within:border-purple-500/70 focus-within:bg-white/[0.06] focus-within:shadow-[0_0_0_3px_rgba(168,85,247,0.12)]';

const PRIMARY_CTA_CLASS =
  'h-[52px] w-full rounded-2xl bg-gradient-to-r from-[#7C3AED] via-[#9333EA] to-[#C026D3] text-white font-semibold text-[15px] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_10px_28px_-8px_rgba(147,51,234,0.65)] hover:brightness-110 active:scale-[0.98] transition-all duration-150 disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap';

const GOOGLE_CTA_CLASS =
  'h-[52px] w-full rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.12] text-white text-[14.5px] font-medium flex items-center justify-center gap-3 active:scale-[0.98] transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap';

const mapAuthErrorToArabic = (
  err: unknown,
  fallback: string = 'حدث خطأ غير متوقع، حاول مرة أخرى'
): string => {
  const raw =
    typeof err === 'string'
      ? err
      : (err as { message?: string; error_description?: string })?.message ||
        (err as { error_description?: string })?.error_description ||
        '';
  const lower = raw.toLowerCase();

  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('load failed') ||
    lower.includes('timeout') ||
    lower.includes('offline') ||
    lower.includes('err_internet')
  ) {
    return 'تأكد من اتصالك بالإنترنت وحاول مرة أخرى';
  }
  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid credentials') ||
    lower.includes('invalid_grant')
  ) {
    return 'اسم المستخدم أو كلمة السر غير صحيحة';
  }
  if (
    lower.includes('already registered') ||
    lower.includes('already exists') ||
    lower.includes('user already') ||
    lower.includes('email_exists')
  ) {
    return 'هذا الحساب مسجّل بالفعل، جرّب تسجيل الدخول';
  }
  if (
    lower.includes('password') &&
    (lower.includes('weak') ||
      lower.includes('short') ||
      lower.includes('least') ||
      lower.includes('characters') ||
      lower.includes('length'))
  ) {
    return 'يجب أن تتكون كلمة السر من 6 أحرف على الأقل';
  }
  if (
    lower.includes('invalid email') ||
    lower.includes('unable to validate email') ||
    lower.includes('email address') && lower.includes('invalid')
  ) {
    return 'يرجى إدخال بريد إلكتروني صحيح';
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('too many') ||
    lower.includes('for security purposes') ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('seconds')
  ) {
    return 'محاولات كثيرة جداً، انتظر قليلاً ثم حاول مجدداً';
  }
  if (lower.includes('email not confirmed')) {
    return 'يرجى تأكيد بريدك الإلكتروني أولاً ثم المحاولة مجدداً';
  }
  if (lower.includes('same password') || lower.includes('different from the old password')) {
    return 'يرجى اختيار كلمة سر جديدة مختلفة عن السابقة';
  }
  if (lower.includes('expired') || lower.includes('invalid otp') || lower.includes('token')) {
    return 'رمز التحقق غير صحيح أو منتهي الصلاحية';
  }
  return fallback;
};

const evaluatePasswordStrength = (password: string): {
  level: 0 | 1 | 2 | 3;
  label: string;
} => {
  if (!password) return { level: 0, label: '' };
  if (password.length < 6) return { level: 1, label: 'ضعيفة' };

  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[a-zA-Z]/.test(password) && /\d/.test(password)) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[^a-zA-Z0-9]/.test(password)) score += 1;

  if (score >= 2 && password.length >= 8) {
    return { level: 3, label: 'قوية' };
  }
  return { level: 2, label: 'متوسطة' };
};

type AuthMode = 'login' | 'register' | 'forgot' | 'reset_password';

interface AuthModalProps {
  forced?: boolean;
  onComplete?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ forced = false, onComplete }) => {
  const {
    isAuthModalOpen,
    setIsAuthModalOpen,
    authPromptMessage,
    isCompletingSignUp,
    setIsCompletingSignUp,
    currentUser,
    setCurrentUser,
    setCurrentUserId,
    users,
    resetToHomeView,
    showToast,
  } = useEva();

  const [mode, setMode] = useState<AuthMode>('login');
  const [regStep, setRegStep] = useState<'details' | 'otp'>('details');

  // Login form state
  const [loginInput, setLoginInput] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Register form state (Username, Email, Password only)
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [isStartingSignup, setIsStartingSignup] = useState(false);

  // Conditional Sign-Up OTP state (shown ONLY when Supabase requires email confirmation)
  const [signupOtp, setSignupOtp] = useState('');
  const [isVerifyingSignupOtp, setIsVerifyingSignupOtp] = useState(false);
  const [isResendingSignupOtp, setIsResendingSignupOtp] = useState(false);
  const [signupResendCooldown, setSignupResendCooldown] = useState(0);

  // Live Username Availability State (450ms debounced)
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'invalid' | 'checking' | 'available' | 'taken'
  >('idle');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const checkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const usernameCheckSeqRef = useRef(0);

  // In-Place Forgot Password State (2-Step 6-Digit OTP Flow)
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSentTo, setForgotSentTo] = useState<string | null>(null);
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [showForgotNewPassword, setShowForgotNewPassword] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [isVerifyingReset, setIsVerifyingReset] = useState(false);
  const [verifiedRecoveryEmail, setVerifiedRecoveryEmail] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState(false);
  const [resetResendCooldown, setResetResendCooldown] = useState(0);

  // In-Place Set New Password State (when returning via Supabase email reset link)
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  // Shared Inline Error & Micro-Feedback State
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [isShaking, setIsShaking] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const isForced = Boolean(forced || isCompletingSignUp);

  const triggerShake = useCallback(() => {
    setIsShaking(true);
    window.setTimeout(() => setIsShaking(false), 450);
  }, []);

  const handleCloseModal = useCallback(() => {
    if (isForced) return;
    setIsAuthModalOpen(false);
    if (typeof window !== 'undefined' && window.location.pathname === '/login') {
      try {
        window.history.replaceState(null, '', '/');
      } catch {}
    }
  }, [isForced, setIsAuthModalOpen]);

  const isInlineOtpRecoveryRef = useRef(false);
  useEffect(() => {
    isInlineOtpRecoveryRef.current = Boolean(mode === 'forgot' && forgotSentTo);
  }, [mode, forgotSentTo]);

  // Listen for Supabase PASSWORD_RECOVERY return event (skip when already in 6-digit inline OTP recovery)
  useEffect(() => {
    const onPasswordRecovery = () => {
      if (isInlineOtpRecoveryRef.current) return;
      setInlineError(null);
      setNewPassword('');
      setConfirmNewPassword('');
      setMode('reset_password');
    };
    window.addEventListener('bisho:password-recovery', onPasswordRecovery);
    return () => window.removeEventListener('bisho:password-recovery', onPasswordRecovery);
  }, []);

  // Allow dismissing AuthModal with Escape key when browsing as Guest
  useEffect(() => {
    if (!isAuthModalOpen || isForced) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCloseModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuthModalOpen, isForced, handleCloseModal]);

  // Clear inline errors whenever mode or step transitions
  useEffect(() => {
    setInlineError(null);
  }, [mode, regStep]);

  // Reset transient state cleanly when modal opens fresh
  useEffect(() => {
    if (isAuthModalOpen && !isCompletingSignUp) {
      setIsLoggingIn(false);
      setIsStartingSignup(false);
      setIsGoogleLoading(false);
      setIsVerifyingSignupOtp(false);
      setIsSendingReset(false);
      setIsVerifyingReset(false);
      setIsUpdatingPassword(false);
      setInlineError(null);
      if (!currentUser && mode !== 'reset_password') {
        setMode('login');
        setRegStep('details');
        setForgotSentTo(null);
        setForgotOtp('');
        setForgotNewPassword('');
        setShowForgotNewPassword(false);
        setVerifiedRecoveryEmail(null);
        setForgotSuccess(false);
      }
    }
  }, [isAuthModalOpen, currentUser, isCompletingSignUp]);

  // Resend cooldown timers
  useEffect(() => {
    if (signupResendCooldown <= 0) return;
    const timer = setInterval(() => {
      setSignupResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [signupResendCooldown]);

  useEffect(() => {
    if (resetResendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResetResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resetResendCooldown]);

  // Password strength calculation (Sign-Up & Recovery New Password)
  const regPasswordStrength = useMemo(
    () => evaluatePasswordStrength(regPassword),
    [regPassword]
  );
  const forgotPasswordStrength = useMemo(
    () => evaluatePasswordStrength(forgotNewPassword),
    [forgotNewPassword]
  );

  // Generate 3 clean available username suggestions if taken
  const generateSuggestions = (base: string, takenSet: Set<string>): string[] => {
    const clean = base.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 14) || 'bisho_user';
    const rand2 = Math.floor(Math.random() * 89 + 10);
    const candidates = [
      `${clean}_${rand2}`,
      `${clean}.x`,
      `${clean}_${new Date().getFullYear().toString().slice(-2)}`,
      `${clean}_1`,
      `${clean}.o`,
    ];

    const results: string[] = [];
    for (const cand of candidates) {
      if (USERNAME_REGEX.test(cand) && !takenSet.has(cand) && !results.includes(cand)) {
        results.push(cand);
        if (results.length === 3) break;
      }
    }

    while (results.length < 3) {
      const extra = `${clean}_${Math.floor(Math.random() * 899 + 100)}`.slice(0, 20);
      if (USERNAME_REGEX.test(extra) && !takenSet.has(extra) && !results.includes(extra)) {
        results.push(extra);
      }
    }
    return results;
  };

  // Parameterized real-time username availability check against Supabase profiles + eva_users
  const checkUsernameAvailability = useCallback(
    async (candidate: string): Promise<boolean> => {
      const clean = candidate.toLowerCase().trim().replace(/^@+/, '');
      if (!USERNAME_REGEX.test(clean)) return false;

      const isTakenLocally = (Array.isArray(users) ? users : []).some(
        (u) =>
          String(u?.username || '').toLowerCase() === clean ||
          String(u?.handle || '').toLowerCase().replace(/^@+/, '') === clean
      );
      if (isTakenLocally) return false;

      try {
        const supabase = getSupabaseClient();
        if (!supabase) return true;

        const escapedForIlike = clean.replace(/[%_\\]/g, '\\$&');

        const queryPromise = (async () => {
          const { data: pData } = await supabase
            .from('profiles')
            .select('username')
            .ilike('username', escapedForIlike)
            .limit(5);

          if (
            pData &&
            pData.some((row) => String(row?.username || '').trim().toLowerCase() === clean)
          ) {
            return false;
          }

          const { data: eData } = await supabase
            .from('eva_users')
            .select('username')
            .ilike('username', escapedForIlike)
            .limit(5);

          if (
            eData &&
            eData.some((row) => String(row?.username || '').trim().toLowerCase() === clean)
          ) {
            return false;
          }

          const { data: hData } = await supabase
            .from('eva_users')
            .select('handle')
            .ilike('handle', `@${escapedForIlike}`)
            .limit(5);

          if (
            hData &&
            hData.some(
              (row) => String(row?.handle || '').trim().toLowerCase().replace(/^@+/, '') === clean
            )
          ) {
            return false;
          }
          return true;
        })();

        const timeoutPromise = new Promise<boolean>((resolve) => {
          window.setTimeout(() => resolve(true), 2000);
        });

        return await Promise.race([queryPromise, timeoutPromise]);
      } catch {
        return true;
      }
    },
    [users]
  );

  // Live debounced (450ms) username validation on Sign-Up details
  useEffect(() => {
    if (mode !== 'register' || regStep !== 'details') return;

    if (checkTimerRef.current) {
      clearTimeout(checkTimerRef.current);
    }

    const raw = regUsername.trim().replace(/^@+/, '');
    if (!raw) {
      setUsernameStatus('idle');
      setSuggestions([]);
      return;
    }

    const clean = raw.toLowerCase();
    if (!USERNAME_REGEX.test(clean)) {
      setSuggestions([]);
      checkTimerRef.current = setTimeout(() => {
        setUsernameStatus('invalid');
      }, 450);
      return () => {
        if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
      };
    }

    setUsernameStatus('checking');
    const seq = ++usernameCheckSeqRef.current;

    checkTimerRef.current = setTimeout(async () => {
      try {
        const isAvailable = await checkUsernameAvailability(clean);
        if (seq !== usernameCheckSeqRef.current) return;

        if (isAvailable) {
          setUsernameStatus('available');
          setSuggestions([]);
        } else {
          setUsernameStatus('taken');
          const takenSet = new Set<string>();
          users.forEach((u) => {
            if (u.username) takenSet.add(u.username.toLowerCase());
            if (u.handle) takenSet.add(u.handle.toLowerCase().replace(/^@+/, ''));
          });
          takenSet.add(clean);
          setSuggestions(generateSuggestions(clean, takenSet));
        }
      } catch {
        if (seq !== usernameCheckSeqRef.current) return;
        setUsernameStatus('idle');
      }
    }, 450);

    return () => {
      if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
    };
  }, [regUsername, mode, regStep, checkUsernameAvailability, users]);

  // Shared profile hydration using `profiles` as Single Source of Truth (never overwrites existing profile)
  const hydrateAndSignInUser = async (
    supabase: NonNullable<ReturnType<typeof getSupabaseClient>>,
    supaUser: {
      id: string;
      email?: string;
      created_at?: string;
      user_metadata?: Record<string, any>;
    },
    fallbackEmail: string,
    options?: { fallbackUsername?: string; isBrandNewSignup?: boolean }
  ): Promise<EvaUser> => {
    const normalizedEmail = (supaUser.email || fallbackEmail).toLowerCase();
    purgeStaleUserCachesForSession(supaUser.id);

    const cleanFallbackUsername = options?.fallbackUsername
      ? options.fallbackUsername.toLowerCase().replace(/^@+/, '')
      : undefined;

    const enrichedAuthUser = {
      ...supaUser,
      email: normalizedEmail,
      user_metadata: {
        ...(supaUser.user_metadata || {}),
        ...(cleanFallbackUsername && !supaUser.user_metadata?.username
          ? { username: cleanFallbackUsername }
          : {}),
      },
    };

    const result = await ensureProfile(supabase, enrichedAuthUser, null);
    let authUser: EvaUser | null = result.user;

    if (!authUser) {
      const existingSameId = users.find((u) => String(u.id) === String(supaUser.id));
      if (existingSameId) {
        authUser = existingSameId;
      } else {
        const cleanUsername = (
          cleanFallbackUsername ||
          normalizedEmail.split('@')[0] ||
          'member'
        )
          .toLowerCase()
          .replace(/^@+/, '');
        authUser = {
          id: supaUser.id,
          username: cleanUsername,
          handle: `@${cleanUsername}`,
          email: normalizedEmail,
          avatar: undefined,
          avatar_url: undefined,
          bio: 'عضو في مجتمع вιѕнσ ✦',
          xp: 0,
          level: 1,
          role: 'user',
          status: 'active',
          is_banned: false,
          isVerified: false,
          isVip: false,
          createdAt: supaUser.created_at || new Date().toISOString(),
          lastActiveAt: new Date().toISOString(),
          stats: {
            postsCount: 0,
            commentsCount: 0,
            followersCount: 0,
            followingCount: 0,
            likesReceived: 0,
          },
          badges: ['عضو موثق'],
        };
      }
    }

    setCurrentUser(authUser);
    setCurrentUserId(authUser.id);
    saveStoredSessionUser(authUser);
    setIsCompletingSignUp(false);
    setIsAuthModalOpen(false);
    try {
      localStorage.setItem('eva_onboarding_completed', 'true');
    } catch {}

    const isNewlyCreated = Boolean(options?.isBrandNewSignup || result.status === 'created');
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
    const isOnAuthRoute =
      currentPath === '/login' ||
      currentPath === '/complete-profile' ||
      currentPath === '/auth/callback';

    if (isNewlyCreated) {
      markWelcomeIntroPendingForNewUser(authUser.id, supaUser.user_metadata);
      markThemePromptPendingForNewUser(authUser.id, supaUser.user_metadata);
      resetToHomeView({ replaceUrl: true, scrollTop: true });
      if (onComplete) {
        onComplete();
      }
    } else if (isOnAuthRoute && onComplete) {
      onComplete();
    }

    return authUser;
  };

  // Non-destructive profile creation ONLY if missing (never overwrites existing profiles)
  const ensureNewAccountProfileRows = async (
    supabase: NonNullable<ReturnType<typeof getSupabaseClient>>,
    userId: string,
    email: string,
    cleanUsername: string
  ) => {
    try {
      const { data: existingProfile } = await supabase
        .from('profiles')
        .select('id')
        .eq('id', userId)
        .maybeSingle();

      if (!existingProfile) {
        await ensureProfileRowIfMissing(supabase, {
          id: userId,
          username: cleanUsername,
          full_name: cleanUsername,
          email,
          avatar_url: null,
          bio: 'عضو جديد في مجتمع вιѕнσ ✦',
        });
      }
    } catch {}

    try {
      await supabase
        .from('eva_users')
        .upsert(
          {
            id: userId,
            username: cleanUsername,
            handle: `@${cleanUsername}`,
            email,
            avatar: null,
            bio: 'عضو جديد في مجتمع вιѕнσ ✦',
            created_at: new Date().toISOString(),
          },
          { onConflict: 'id', ignoreDuplicates: true }
        );
    } catch {}
  };

  // Resolve real email from username for existing Supabase accounts (supports both real-email & legacy @eva.local)
  const resolveLoginEmailFromIdentifier = async (
    supabase: NonNullable<ReturnType<typeof getSupabaseClient>>,
    rawIdentifier: string
  ): Promise<{ email: string; cleanUsername: string }> => {
    const trimmed = rawIdentifier.trim();
    if (trimmed.includes('@') && !trimmed.startsWith('@')) {
      const normalized = trimmed.toLowerCase();
      return { email: normalized, cleanUsername: normalized.split('@')[0] || normalized };
    }

    const cleanUsername = trimmed.toLowerCase().replace(/^@+/, '');

    // 1. Check Supabase `profiles` table (exact case-insensitive match with escaped ILIKE wildcards)
    if (cleanUsername && /^[a-z0-9._-]+$/.test(cleanUsername)) {
      const escapedForIlike = cleanUsername.replace(/[%_\\]/g, '\\$&');
      try {
        const { data: profileRows } = await supabase
          .from('profiles')
          .select('email, username')
          .ilike('username', escapedForIlike)
          .limit(5);

        const exactProfile = (profileRows || []).find(
          (r) => String(r?.username || '').trim().toLowerCase() === cleanUsername
        );
        if (exactProfile?.email && typeof exactProfile.email === 'string' && exactProfile.email.includes('@')) {
          return { email: exactProfile.email.trim().toLowerCase(), cleanUsername };
        }
      } catch {}

      // 2. Fallback check in `eva_users`
      try {
        const { data: evaRows } = await supabase
          .from('eva_users')
          .select('email, username')
          .ilike('username', escapedForIlike)
          .limit(5);

        const exactEva = (evaRows || []).find(
          (r) => String(r?.username || '').trim().toLowerCase() === cleanUsername
        );
        if (exactEva?.email && typeof exactEva.email === 'string' && exactEva.email.includes('@')) {
          return { email: exactEva.email.trim().toLowerCase(), cleanUsername };
        }

        const { data: handleRows } = await supabase
          .from('eva_users')
          .select('email, handle')
          .ilike('handle', `@${escapedForIlike}`)
          .limit(5);

        const exactHandle = (handleRows || []).find(
          (r) => String(r?.handle || '').trim().toLowerCase().replace(/^@+/, '') === cleanUsername
        );
        if (exactHandle?.email && typeof exactHandle.email === 'string' && exactHandle.email.includes('@')) {
          return { email: exactHandle.email.trim().toLowerCase(), cleanUsername };
        }
      } catch {}
    }

    // 3. Fallback check in already-loaded local users array
    const localMatch = (Array.isArray(users) ? users : []).find(
      (u) =>
        (String(u?.username || '').toLowerCase() === cleanUsername ||
          String(u?.handle || '').toLowerCase().replace(/^@+/, '') === cleanUsername) &&
        u?.email &&
        u.email.includes('@')
    );
    if (localMatch?.email) {
      return { email: localMatch.email.trim().toLowerCase(), cleanUsername };
    }

    // 4. Legacy fallback format
    return { email: `${cleanUsername}@eva.local`, cleanUsername };
  };

  if (!isAuthModalOpen && !isForced) return null;

  // ==========================================
  // 1. LOGIN HANDLER (Email OR Username)
  // ==========================================
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setInlineError(null);

    const rawInput = loginInput.trim();
    if (!rawInput || !loginPassword) {
      setInlineError('يرجى إدخال اسم المستخدم أو البريد الإلكتروني وكلمة السر');
      triggerShake();
      return;
    }

    setIsLoggingIn(true);
    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setInlineError('تأكد من اتصالك بالإنترنت وحاول مرة أخرى');
        triggerShake();
        return;
      }

      const { email, cleanUsername } = await resolveLoginEmailFromIdentifier(supabase, rawInput);

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: loginPassword,
      });

      if (error || !data.user) {
        setInlineError(
          mapAuthErrorToArabic(error, 'اسم المستخدم أو كلمة السر غير صحيحة')
        );
        triggerShake();
        return;
      }

      const authUser = await hydrateAndSignInUser(supabase, data.user, email, {
        fallbackUsername: cleanUsername,
        isBrandNewSignup: false,
      });

      setLoginInput('');
      setLoginPassword('');
      setInlineError(null);
      showToast(`أهلاً بعودتك ${authUser.username}`, undefined, 'success');
    } catch (err) {
      setInlineError(mapAuthErrorToArabic(err, 'تأكد من اتصالك بالإنترنت وحاول مرة أخرى'));
      triggerShake();
    } finally {
      setIsLoggingIn(false);
    }
  };

  // ==========================================
  // 2. STREAMLINED SIGN-UP (Username, Email, Password)
  // ==========================================
  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isStartingSignup) return;
    setInlineError(null);

    const cleanUsername = regUsername.trim().toLowerCase().replace(/^@+/, '');
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setInlineError('اسم المستخدم يجب أن يكون بين 3 و20 حرفاً (أحرف إنجليزية، أرقام، _ أو . فقط)');
      triggerShake();
      return;
    }

    if (usernameStatus === 'taken') {
      setInlineError('اسم المستخدم مستخدم بالفعل، اختر اسماً آخر');
      triggerShake();
      return;
    }

    const normalizedEmail = regEmail.trim().toLowerCase();
    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      setInlineError('يرجى إدخال بريد إلكتروني صحيح');
      triggerShake();
      return;
    }

    if (!regPassword || regPassword.length < 6) {
      setInlineError('يجب أن تتكون كلمة السر من 6 أحرف على الأقل');
      triggerShake();
      return;
    }

    setIsStartingSignup(true);
    try {
      // Confirm live username availability before creating auth user
      if (usernameStatus !== 'available') {
        const available = await checkUsernameAvailability(cleanUsername);
        if (!available) {
          setUsernameStatus('taken');
          const takenSet = new Set<string>();
          users.forEach((u) => {
            if (u.username) takenSet.add(u.username.toLowerCase());
            if (u.handle) takenSet.add(u.handle.toLowerCase().replace(/^@+/, ''));
          });
          takenSet.add(cleanUsername);
          setSuggestions(generateSuggestions(cleanUsername, takenSet));
          setInlineError('اسم المستخدم مستخدم بالفعل، اختر اسماً آخر');
          triggerShake();
          return;
        }
        setUsernameStatus('available');
      }

      const supabase = getSupabaseClient();
      if (!supabase) {
        setInlineError('تأكد من اتصالك بالإنترنت وحاول مرة أخرى');
        triggerShake();
        return;
      }

      // Guard onAuthStateChange while creating profile row cleanly
      setIsCompletingSignUp(true);

      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password: regPassword,
        options: {
          data: {
            username: cleanUsername,
            full_name: cleanUsername,
            handle: `@${cleanUsername}`,
          },
        },
      });

      if (error) {
        setIsCompletingSignUp(false);
        setInlineError(
          mapAuthErrorToArabic(error, 'تعذر إنشاء الحساب، تحقق من بياناتك وحاول مجدداً')
        );
        triggerShake();
        return;
      }

      // Detect duplicate registered email when Supabase email confirmation is enabled
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setIsCompletingSignUp(false);
        setInlineError('هذا الحساب مسجّل بالفعل، جرّب تسجيل الدخول');
        triggerShake();
        return;
      }

      if (!data.session) {
        // Supabase requires email confirmation -> transition seamlessly in-place to 6-digit OTP
        setSignupOtp('');
        setSignupResendCooldown(60);
        setRegStep('otp');
        return;
      }

      if (data.user) {
        await ensureNewAccountProfileRows(
          supabase,
          data.user.id,
          data.user.email || normalizedEmail,
          cleanUsername
        );
        await hydrateAndSignInUser(supabase, data.user, normalizedEmail, {
          fallbackUsername: cleanUsername,
          isBrandNewSignup: true,
        });
        setRegUsername('');
        setRegEmail('');
        setRegPassword('');
        setUsernameStatus('idle');
        setSuggestions([]);
      }
    } catch (err) {
      setIsCompletingSignUp(false);
      setInlineError(mapAuthErrorToArabic(err, 'تأكد من اتصالك بالإنترنت وحاول مرة أخرى'));
      triggerShake();
    } finally {
      setIsStartingSignup(false);
    }
  };

  // Conditional OTP Verification (only if Supabase requires email confirmation)
  const handleVerifySignupOtp = async (codeOverride?: string) => {
    const token = (codeOverride ?? signupOtp).trim();
    if (token.length !== 6 || isVerifyingSignupOtp) return;

    const normalizedEmail = regEmail.trim().toLowerCase();
    const cleanUsername = regUsername.trim().toLowerCase().replace(/^@+/, '');

    setInlineError(null);
    setIsVerifyingSignupOtp(true);
    setIsCompletingSignUp(true);

    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setInlineError('تأكد من اتصالك بالإنترنت وحاول مرة أخرى');
        return;
      }

      const { data, error } = await supabase.auth.verifyOtp({
        email: normalizedEmail,
        token,
        type: 'signup',
      });

      if (error || !data.user) {
        setInlineError(mapAuthErrorToArabic(error, 'رمز التحقق غير صحيح أو منتهي الصلاحية'));
        setSignupOtp('');
        triggerShake();
        return;
      }

      await ensureNewAccountProfileRows(
        supabase,
        data.user.id,
        data.user.email || normalizedEmail,
        cleanUsername
      );

      await hydrateAndSignInUser(supabase, data.user, normalizedEmail, {
        fallbackUsername: cleanUsername,
        isBrandNewSignup: true,
      });

      setRegUsername('');
      setRegEmail('');
      setRegPassword('');
      setSignupOtp('');
      setRegStep('details');
      setUsernameStatus('idle');
      setSuggestions([]);
    } catch (err) {
      setInlineError(mapAuthErrorToArabic(err, 'رمز التحقق غير صحيح أو منتهي الصلاحية'));
      setSignupOtp('');
      triggerShake();
    } finally {
      setIsVerifyingSignupOtp(false);
    }
  };

  const handleResendSignupOtp = async () => {
    if (signupResendCooldown > 0 || isResendingSignupOtp) return;
    const normalizedEmail = regEmail.trim().toLowerCase();
    if (!normalizedEmail) return;

    setInlineError(null);
    setIsResendingSignupOtp(true);
    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setInlineError('تأكد من اتصالك بالإنترنت وحاول مرة أخرى');
        return;
      }
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: normalizedEmail,
      });
      if (error) {
        setInlineError(mapAuthErrorToArabic(error, 'تعذر إعادة إرسال الرمز، حاول لاحقاً'));
        return;
      }
      setSignupResendCooldown(60);
      showToast('تم إرسال رمز تحقق جديد إلى بريدك الإلكتروني', undefined, 'success');
    } catch (err) {
      setInlineError(mapAuthErrorToArabic(err, 'تأكد من اتصالك بالإنترنت وحاول مرة أخرى'));
    } finally {
      setIsResendingSignupOtp(false);
    }
  };

  // ==========================================
  // 3. GOOGLE OAUTH (Strict Non-Destructive Profile Protection)
  // ==========================================
  const handleGoogleLogin = async () => {
    if (isGoogleLoading) return;
    setInlineError(null);
    setIsGoogleLoading(true);
    setIsCompletingSignUp(false);

    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setInlineError('تأكد من اتصالك بالإنترنت وحاول مرة أخرى');
        return;
      }

      if (!currentUser) {
        try {
          await supabase.auth.signOut({ scope: 'local' });
        } catch {}
      }

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo:
            typeof window !== 'undefined' &&
            new URLSearchParams(window.location.search).get('devlab') === '1'
              ? `${window.location.origin}${window.location.pathname}?devlab=1`
              : window.location.origin,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });

      if (error) {
        setInlineError(
          mapAuthErrorToArabic(error, 'تعذر تسجيل الدخول عبر Google، حاول مجدداً')
        );
        triggerShake();
      }
    } catch (err) {
      setInlineError(mapAuthErrorToArabic(err, 'تأكد من اتصالك بالإنترنت وحاول مرة أخرى'));
      triggerShake();
    } finally {
      setIsGoogleLoading(false);
    }
  };

  // ==========================================
  // 4. IN-PLACE FORGOT PASSWORD (2-Step 6-Digit OTP Code Flow)
  // ==========================================
  const handleOpenForgot = () => {
    const prefill = loginInput.includes('@') && !loginInput.startsWith('@') ? loginInput.trim() : '';
    setForgotEmail(prefill);
    setForgotSentTo(null);
    setForgotOtp('');
    setForgotNewPassword('');
    setShowForgotNewPassword(false);
    setVerifiedRecoveryEmail(null);
    setForgotSuccess(false);
    setResetResendCooldown(0);
    setInlineError(null);
    setMode('forgot');
  };

  const handleSendResetCode = async (e?: React.FormEvent, isResend = false) => {
    e?.preventDefault();
    if (isSendingReset) return;
    if (isResend && resetResendCooldown > 0) return;
    setInlineError(null);

    const cleanEmail = (isResend && forgotSentTo ? forgotSentTo : forgotEmail).trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      setInlineError('يرجى إدخال بريد إلكتروني صحيح');
      triggerShake();
      return;
    }

    setIsSendingReset(true);
    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setInlineError('تأكد من اتصالك بالإنترنت وحاول مرة أخرى');
        return;
      }

      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail);

      if (error) {
        setInlineError(
          mapAuthErrorToArabic(error, 'تعذر إرسال رمز التحقق، حاول مجدداً')
        );
        triggerShake();
        return;
      }

      setForgotSentTo(cleanEmail);
      setForgotOtp('');
      setVerifiedRecoveryEmail(null);
      setForgotSuccess(false);
      setResetResendCooldown(59);
      if (isResend) {
        showToast('تم إرسال رمز تحقق جديد إلى بريدك الإلكتروني', undefined, 'success');
      }
    } catch (err) {
      setInlineError(mapAuthErrorToArabic(err, 'تأكد من اتصالك بالإنترنت وحاول مرة أخرى'));
      triggerShake();
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleVerifyResetAndUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVerifyingReset || !forgotSentTo) return;
    setInlineError(null);

    const cleanEmail = forgotSentTo.trim().toLowerCase();
    const otpCode = forgotOtp.replace(/\D/g, '').slice(0, 6);

    if (otpCode.length !== 6) {
      setInlineError('يرجى إدخال رمز التحقق المكون من 6 أرقام');
      triggerShake();
      return;
    }

    if (!forgotNewPassword || forgotNewPassword.length < 6) {
      setInlineError('يجب أن تتكون كلمة السر الجديدة من 6 أحرف على الأقل');
      triggerShake();
      return;
    }

    setIsVerifyingReset(true);
    setIsCompletingSignUp(true);
    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setIsCompletingSignUp(false);
        setInlineError('تأكد من اتصالك بالإنترنت وحاول مرة أخرى');
        return;
      }

      // 1. Verify 6-digit recovery OTP unless already verified for this exact email & attempt
      if (verifiedRecoveryEmail !== cleanEmail) {
        const { error: verifyError } = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: otpCode,
          type: 'recovery',
        });

        if (verifyError) {
          setIsCompletingSignUp(false);
          setInlineError(
            mapAuthErrorToArabic(verifyError, 'رمز التحقق غير صحيح أو منتهي الصلاحية')
          );
          triggerShake();
          return;
        }
        setVerifiedRecoveryEmail(cleanEmail);
      }

      // 2. Update user password inside the verified recovery session
      const { data: updateData, error: updateError } = await supabase.auth.updateUser({
        password: forgotNewPassword,
      });

      if (updateError) {
        setInlineError(
          mapAuthErrorToArabic(updateError, 'تعذر تحديث كلمة السر، حاول مجدداً')
        );
        triggerShake();
        return;
      }

      // 3. Brief sleek success state, then sign user cleanly into the app
      setForgotSuccess(true);
      setLoginInput(cleanEmail);

      const resolvedUser = updateData?.user || (await supabase.auth.getUser()).data?.user || null;

      window.setTimeout(async () => {
        try {
          if (resolvedUser) {
            await hydrateAndSignInUser(supabase, resolvedUser, resolvedUser.email || cleanEmail, {
              isBrandNewSignup: false,
            });
          } else {
            setIsCompletingSignUp(false);
            setMode('login');
          }
        } catch {
          setIsCompletingSignUp(false);
          setMode('login');
        } finally {
          setIsCompletingSignUp(false);
          setForgotOtp('');
          setForgotNewPassword('');
          setShowForgotNewPassword(false);
          setForgotSentTo(null);
          setVerifiedRecoveryEmail(null);
          setForgotSuccess(false);
        }
      }, 1100);
    } catch (err) {
      if (verifiedRecoveryEmail !== cleanEmail) {
        setIsCompletingSignUp(false);
      }
      setInlineError(mapAuthErrorToArabic(err, 'رمز التحقق غير صحيح أو منتهي الصلاحية'));
      triggerShake();
    } finally {
      setIsVerifyingReset(false);
    }
  };

  // ==========================================
  // 5. IN-PLACE SET NEW PASSWORD (On Reset Link Return)
  // ==========================================
  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUpdatingPassword) return;
    setInlineError(null);

    if (!newPassword || newPassword.length < 6) {
      setInlineError('يجب أن تتكون كلمة السر من 6 أحرف على الأقل');
      triggerShake();
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setInlineError('كلمتا السر غير متطابقتين');
      triggerShake();
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setInlineError('تأكد من اتصالك بالإنترنت وحاول مرة أخرى');
        return;
      }

      const { data, error } = await supabase.auth.updateUser({ password: newPassword });
      if (error || !data.user) {
        setInlineError(mapAuthErrorToArabic(error, 'تعذر تحديث كلمة السر، حاول مجدداً'));
        triggerShake();
        return;
      }

      await hydrateAndSignInUser(supabase, data.user, data.user.email || '', {
        isBrandNewSignup: false,
      });
      setNewPassword('');
      setConfirmNewPassword('');
      setMode('login');
      showToast('تم تحديث كلمة السر بنجاح', undefined, 'success');
    } catch (err) {
      setInlineError(mapAuthErrorToArabic(err, 'تأكد من اتصالك بالإنترنت وحاول مرة أخرى'));
      triggerShake();
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleBackAction = () => {
    setInlineError(null);
    if (mode === 'register' && regStep === 'otp') {
      setIsCompletingSignUp(false);
      setRegStep('details');
      return;
    }
    if (mode === 'forgot') {
      setIsCompletingSignUp(false);
      if (forgotSentTo && !forgotSuccess) {
        setForgotSentTo(null);
        setForgotOtp('');
        setForgotNewPassword('');
        setShowForgotNewPassword(false);
        setVerifiedRecoveryEmail(null);
        return;
      }
      setForgotSentTo(null);
      setForgotOtp('');
      setForgotNewPassword('');
      setShowForgotNewPassword(false);
      setVerifiedRecoveryEmail(null);
      setForgotSuccess(false);
      setMode('login');
      return;
    }
    if (mode === 'reset_password') {
      setIsCompletingSignUp(false);
      setMode('login');
    }
  };

  const showBackButton =
    mode === 'forgot' || mode === 'reset_password' || (mode === 'register' && regStep === 'otp');

  const showModeSwitcher = mode === 'login' || (mode === 'register' && regStep === 'details');

  const heroSubtitle =
    mode === 'forgot' && forgotSentTo && !forgotSuccess
      ? 'تم إرسال رمز التحقق'
      : mode === 'forgot'
      ? 'استعادة كلمة السر'
      : mode === 'reset_password'
      ? 'تعيين كلمة سر جديدة'
      : mode === 'register' && regStep === 'otp'
      ? 'أدخل رمز التحقق المرسل لبريدك'
      : mode === 'register'
      ? 'أنشئ حسابك في عالم بيشو'
      : 'أهلاً بعودتك';

  const isSignUpReady =
    !isStartingSignup &&
    USERNAME_REGEX.test(regUsername.trim().replace(/^@+/, '')) &&
    usernameStatus !== 'taken' &&
    usernameStatus !== 'checking' &&
    EMAIL_REGEX.test(regEmail.trim()) &&
    regPassword.length >= 6;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[9990] min-h-[100dvh] h-[100dvh] w-full bg-[#050507] text-white overflow-y-auto overflow-x-hidden select-none animate-bisho-auth-sheet-in"
    >
      {/* Single Ultra-Subtle Ambient Radial Purple Glow behind Top Logo */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 -top-24 h-[380px] flex justify-center overflow-hidden"
      >
        <div className="w-[460px] h-[460px] rounded-full bg-[radial-gradient(circle,rgba(147,51,234,0.16)_0%,rgba(124,58,237,0.05)_42%,transparent_72%)]" />
      </div>

      {/* Scrollable Safe-Area Container (Mobile Keyboard Safe) */}
      <div className="relative z-10 min-h-[100dvh] w-full max-w-[410px] mx-auto px-6 py-8 safe-top safe-bottom flex flex-col">
        {/* ================= 1. ULTRA-MINIMAL TOP BAR ================= */}
        <div className="flex items-center justify-between min-h-[44px] mb-2">
          {showBackButton ? (
            <button
              type="button"
              onClick={handleBackAction}
              aria-label="رجوع"
              className="min-h-[44px] min-w-[44px] -mr-1.5 flex items-center justify-center cursor-pointer group"
            >
              <span className="w-9 h-9 rounded-full bg-white/[0.06] group-hover:bg-white/[0.1] border border-white/[0.08] text-white/75 group-hover:text-white flex items-center justify-center group-active:scale-95 transition-all duration-150">
                <ArrowRight className="w-4 h-4" />
              </span>
            </button>
          ) : !isForced ? (
            <button
              type="button"
              onClick={handleCloseModal}
              aria-label="إغلاق ومتابعة التصفح"
              className="min-h-[44px] min-w-[44px] -mr-1.5 flex items-center justify-center cursor-pointer group"
            >
              <span className="w-9 h-9 rounded-full bg-white/[0.06] group-hover:bg-white/[0.1] border border-white/[0.08] text-white/75 group-hover:text-white flex items-center justify-center group-active:scale-95 transition-all duration-150">
                <X className="w-4 h-4" />
              </span>
            </button>
          ) : (
            <div className="w-9 h-9" />
          )}
          <div className="w-9 h-9" />
        </div>

        {/* ================= 2. CENTERED AUTH CONTENT ================= */}
        <div className="my-auto w-full flex flex-col pb-4">
          {/* Hero Header: 100% Static Transparent Planet + Signature BISHσ Wordmark */}
          <div className="flex flex-col items-center text-center mb-7 bg-transparent border-0 shadow-none ring-0 p-0">
            <img
              src={PLANET_LOGO_PATH}
              alt="BISHO"
              draggable={false}
              className="w-24 h-24 object-contain bg-transparent border-0 shadow-none ring-0 p-0 select-none pointer-events-none animate-none transition-none transform-none"
            />

            <h1
              dir="ltr"
              className="mt-1 text-[28px] font-bold tracking-[0.22em] leading-none flex items-center justify-center select-none"
            >
              <span className="text-white">BISH</span>
              <span className="text-[#A855F7] drop-shadow-[0_0_16px_rgba(168,85,247,0.85)]">
                σ
              </span>
            </h1>

            {authPromptMessage && showModeSwitcher ? (
              <div className="mt-3 px-4 py-1.5 rounded-full bg-white/[0.05] border border-purple-400/20 text-[12.5px] font-medium text-purple-100/90 leading-relaxed max-w-[320px]">
                {authPromptMessage}
              </div>
            ) : (
              <p className="mt-2.5 text-[14px] text-white/55 font-normal leading-relaxed">
                {heroSubtitle}
              </p>
            )}
          </div>

          {/* Silky Animated Segmented Mode Switcher */}
          {showModeSwitcher && (
            <div
              role="tablist"
              aria-label="اختيار وضع المصادقة"
              className="w-full p-1 rounded-2xl bg-white/[0.04] border border-white/[0.07] grid grid-cols-2 relative mb-6"
            >
              <div
                aria-hidden="true"
                className={`absolute top-1 bottom-1 right-1 w-[calc(50%-4px)] rounded-xl bg-white/[0.1] border border-white/[0.08] shadow-[0_2px_12px_rgba(0,0,0,0.35)] pointer-events-none transition-transform duration-300 ease-out will-change-transform ${
                  mode === 'register' ? '-translate-x-full' : 'translate-x-0'
                }`}
              />

              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => {
                  setIsCompletingSignUp(false);
                  setMode('login');
                  setRegStep('details');
                  setInlineError(null);
                }}
                className={`relative z-10 h-11 rounded-xl text-[14px] font-semibold whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                  mode === 'login' ? 'text-white' : 'text-white/45 hover:text-white/75'
                }`}
              >
                تسجيل الدخول
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => {
                  setMode('register');
                  setRegStep('details');
                  setInlineError(null);
                }}
                className={`relative z-10 h-11 rounded-xl text-[14px] font-semibold whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                  mode === 'register' ? 'text-white' : 'text-white/45 hover:text-white/75'
                }`}
              >
                حساب جديد
              </button>
            </div>
          )}

          {/* ============================================================== */}
          {/* VIEW A: LOGIN                                                  */}
          {/* ============================================================== */}
          {mode === 'login' && (
            <div
              key="auth-login"
              className="w-full flex flex-col animate-in fade-in duration-200"
            >
              <form
                onSubmit={handleLoginSubmit}
                noValidate
                className={`w-full space-y-3.5 ${isShaking ? 'animate-shake' : ''}`}
              >
                {/* Email or Username Input */}
                <div className={GLASS_INPUT_WRAPPER}>
                  <User className="w-[18px] h-[18px] text-white/35 group-focus-within:text-purple-400 transition-colors shrink-0 ml-3" />
                  <input
                    type="text"
                    value={loginInput}
                    onChange={(e) => {
                      setLoginInput(e.target.value);
                      if (inlineError) setInlineError(null);
                    }}
                    placeholder="اسم المستخدم أو البريد الإلكتروني"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    dir={loginInput ? 'ltr' : 'rtl'}
                    className={`w-full h-full bg-transparent text-[15px] text-white placeholder:text-white/35 focus:outline-none ${
                      loginInput ? 'text-left' : 'text-right'
                    }`}
                  />
                </div>

                {/* Password Input */}
                <div className={GLASS_INPUT_WRAPPER}>
                  <Lock className="w-[18px] h-[18px] text-white/35 group-focus-within:text-purple-400 transition-colors shrink-0 ml-3" />
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    value={loginPassword}
                    onChange={(e) => {
                      setLoginPassword(e.target.value);
                      if (inlineError) setInlineError(null);
                    }}
                    placeholder="كلمة السر"
                    autoComplete="current-password"
                    enterKeyHint="go"
                    dir={loginPassword ? 'ltr' : 'rtl'}
                    className={`w-full h-full bg-transparent text-[15px] text-white placeholder:text-white/35 focus:outline-none ${
                      loginPassword ? 'text-left' : 'text-right'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={showLoginPassword ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
                    className="min-w-[40px] min-h-[44px] -ml-2 flex items-center justify-center text-white/40 hover:text-white/80 transition-colors shrink-0 cursor-pointer"
                  >
                    {showLoginPassword ? (
                      <EyeOff className="w-[18px] h-[18px]" />
                    ) : (
                      <Eye className="w-[18px] h-[18px]" />
                    )}
                  </button>
                </div>

                {/* Inline Forgot Password Trigger */}
                <div className="flex justify-end pt-0.5">
                  <button
                    type="button"
                    onClick={handleOpenForgot}
                    className="min-h-[36px] px-1 text-[13px] font-medium text-white/50 hover:text-purple-300 transition-colors cursor-pointer"
                  >
                    نسيت كلمة السر؟
                  </button>
                </div>

                {/* Clean Inline Arabic Error Banner */}
                {inlineError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-2xl bg-rose-500/[0.1] border border-rose-500/25 text-rose-200 flex items-center gap-2.5 text-[13px] leading-snug animate-in fade-in duration-150"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                    <span>{inlineError}</span>
                  </div>
                )}

                {/* High-Contrast Primary CTA */}
                <button
                  type="submit"
                  disabled={isLoggingIn || isGoogleLoading}
                  className={PRIMARY_CTA_CLASS}
                >
                  {isLoggingIn ? (
                    <>
                      <Loader2 className="w-4.5 h-4.5 animate-spin" />
                      <span>جاري تسجيل الدخول...</span>
                    </>
                  ) : (
                    'تسجيل الدخول'
                  )}
                </button>
              </form>

              {/* Hairline Gradient Divider */}
              <div className="flex items-center gap-3.5 my-5">
                <div className="flex-1 h-px bg-gradient-to-l from-white/[0.12] to-transparent" />
                <span className="text-[12px] text-white/40 font-medium">أو</span>
                <div className="flex-1 h-px bg-gradient-to-r from-white/[0.12] to-transparent" />
              </div>

              {/* Elevated Dark Glass Google Sign-In CTA */}
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={isGoogleLoading || isLoggingIn}
                className={GOOGLE_CTA_CLASS}
              >
                {isGoogleLoading ? (
                  <Loader2 className="w-4.5 h-4.5 animate-spin text-purple-300" />
                ) : (
                  <GoogleIcon />
                )}
                <span>المتابعة باستخدام Google</span>
              </button>
            </div>
          )}

          {/* ============================================================== */}
          {/* VIEW B: STREAMLINED SIGN-UP (Username, Email, Password)        */}
          {/* ============================================================== */}
          {mode === 'register' && regStep === 'details' && (
            <div
              key="auth-register-details"
              className="w-full flex flex-col animate-in fade-in duration-200"
            >
              <form
                onSubmit={handleSignUpSubmit}
                noValidate
                className={`w-full space-y-3.5 ${isShaking ? 'animate-shake' : ''}`}
              >
                {/* Live-Checked Username Field */}
                <div className="space-y-2">
                  <div
                    className={`${GLASS_INPUT_WRAPPER} ${
                      usernameStatus === 'available'
                        ? '!border-emerald-500/45'
                        : usernameStatus === 'taken' || usernameStatus === 'invalid'
                        ? '!border-rose-500/45'
                        : ''
                    }`}
                  >
                    <AtSign className="w-[18px] h-[18px] text-white/35 group-focus-within:text-purple-400 transition-colors shrink-0 ml-3" />
                    <input
                      type="text"
                      value={regUsername}
                      onChange={(e) => {
                        const sanitized = e.target.value
                          .replace(/\s+/g, '')
                          .replace(/^@+/, '')
                          .slice(0, 20);
                        setRegUsername(sanitized);
                        if (inlineError) setInlineError(null);
                      }}
                      placeholder="اسم المستخدم"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      enterKeyHint="next"
                      dir={regUsername ? 'ltr' : 'rtl'}
                      className={`w-full h-full bg-transparent text-[15px] text-white placeholder:text-white/35 focus:outline-none ${
                        regUsername ? 'text-left' : 'text-right'
                      }`}
                    />

                    {/* Crisp Live Availability Indicator Inside Field */}
                    <div className="shrink-0 mr-2 flex items-center">
                      {usernameStatus === 'checking' && (
                        <Loader2 className="w-4 h-4 text-purple-400 animate-spin" />
                      )}
                      {usernameStatus === 'available' && (
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-emerald-400 whitespace-nowrap">
                          <Check className="w-3.5 h-3.5" />
                          <span>متاح</span>
                        </span>
                      )}
                      {usernameStatus === 'taken' && (
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-rose-400 whitespace-nowrap">
                          <X className="w-3.5 h-3.5" />
                          <span>مستخدم بالفعل</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {usernameStatus === 'invalid' && (
                    <p className="px-1 text-[11.5px] text-rose-300/90 leading-snug">
                      استخدم 3 إلى 20 حرفاً إنجليزياً أو أرقاماً أو ( _ / . ) فقط
                    </p>
                  )}

                  {usernameStatus === 'taken' && suggestions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 px-0.5 animate-in fade-in duration-150">
                      <span className="text-[11.5px] text-white/45 ml-1">مقترحات متاحة:</span>
                      {suggestions.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          dir="ltr"
                          onClick={() => {
                            setRegUsername(sug);
                            setUsernameStatus('available');
                            setSuggestions([]);
                            setInlineError(null);
                          }}
                          className="px-2.5 py-1 rounded-xl bg-white/[0.05] hover:bg-purple-500/20 border border-white/[0.08] hover:border-purple-400/35 text-[12px] text-white/85 font-medium transition-colors cursor-pointer"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Email Input */}
                <div className={GLASS_INPUT_WRAPPER}>
                  <Mail className="w-[18px] h-[18px] text-white/35 group-focus-within:text-purple-400 transition-colors shrink-0 ml-3" />
                  <input
                    type="email"
                    value={regEmail}
                    onChange={(e) => {
                      setRegEmail(e.target.value);
                      if (inlineError) setInlineError(null);
                    }}
                    placeholder="البريد الإلكتروني"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    dir={regEmail ? 'ltr' : 'rtl'}
                    className={`w-full h-full bg-transparent text-[15px] text-white placeholder:text-white/35 focus:outline-none ${
                      regEmail ? 'text-left' : 'text-right'
                    }`}
                  />
                </div>

                {/* Password Input + Ultra-Thin 3-Segment Strength Micro-Bar */}
                <div className="space-y-2">
                  <div className={GLASS_INPUT_WRAPPER}>
                    <Lock className="w-[18px] h-[18px] text-white/35 group-focus-within:text-purple-400 transition-colors shrink-0 ml-3" />
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      value={regPassword}
                      onChange={(e) => {
                        setRegPassword(e.target.value);
                        if (inlineError) setInlineError(null);
                      }}
                      placeholder="كلمة السر (6 أحرف على الأقل)"
                      autoComplete="new-password"
                      enterKeyHint="done"
                      dir={regPassword ? 'ltr' : 'rtl'}
                      className={`w-full h-full bg-transparent text-[15px] text-white placeholder:text-white/35 focus:outline-none ${
                        regPassword ? 'text-left' : 'text-right'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword((prev) => !prev)}
                      aria-label={showRegPassword ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
                      className="min-w-[40px] min-h-[44px] -ml-2 flex items-center justify-center text-white/40 hover:text-white/80 transition-colors shrink-0 cursor-pointer"
                    >
                      {showRegPassword ? (
                        <EyeOff className="w-[18px] h-[18px]" />
                      ) : (
                        <Eye className="w-[18px] h-[18px]" />
                      )}
                    </button>
                  </div>

                  {/* Password Strength Micro-Bar (Only While Typing) */}
                  {regPassword.length > 0 && (
                    <div className="px-1 flex items-center gap-2.5 animate-in fade-in duration-150">
                      <div className="flex-1 grid grid-cols-3 gap-1.5" aria-hidden="true">
                        {[1, 2, 3].map((seg) => {
                          const isActive = seg <= regPasswordStrength.level;
                          let segClass = 'bg-white/[0.1]';
                          if (isActive) {
                            if (regPasswordStrength.level === 1) {
                              segClass = 'bg-rose-500';
                            } else if (regPasswordStrength.level === 2) {
                              segClass = 'bg-amber-400';
                            } else {
                              segClass = 'bg-gradient-to-r from-purple-400 to-emerald-400';
                            }
                          }
                          return (
                            <span
                              key={seg}
                              className={`h-[3px] rounded-full transition-colors duration-200 ${segClass}`}
                            />
                          );
                        })}
                      </div>
                      <span
                        className={`text-[11px] font-medium shrink-0 ${
                          regPasswordStrength.level === 1
                            ? 'text-rose-400'
                            : regPasswordStrength.level === 2
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                        }`}
                      >
                        {regPasswordStrength.label}
                      </span>
                    </div>
                  )}
                </div>

                {/* Clean Inline Arabic Error Banner */}
                {inlineError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-2xl bg-rose-500/[0.1] border border-rose-500/25 text-rose-200 flex items-center gap-2.5 text-[13px] leading-snug animate-in fade-in duration-150"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                    <span>{inlineError}</span>
                  </div>
                )}

                {/* High-Contrast Primary CTA */}
                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={!isSignUpReady || isGoogleLoading}
                    className={PRIMARY_CTA_CLASS}
                  >
                    {isStartingSignup ? (
                      <>
                        <Loader2 className="w-4.5 h-4.5 animate-spin" />
                        <span>جاري إنشاء الحساب...</span>
                      </>
                    ) : (
                      'إنشاء الحساب'
                    )}
                  </button>
                </div>
              </form>

              {/* Hairline Gradient Divider */}
              <div className="flex items-center gap-3.5 my-5">
                <div className="flex-1 h-px bg-gradient-to-l from-white/[0.12] to-transparent" />
                <span className="text-[12px] text-white/40 font-medium">أو</span>
                <div className="flex-1 h-px bg-gradient-to-r from-white/[0.12] to-transparent" />
              </div>

              {/* Elevated Dark Glass Google Sign-In CTA */}
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={isGoogleLoading || isStartingSignup}
                className={GOOGLE_CTA_CLASS}
              >
                {isGoogleLoading ? (
                  <Loader2 className="w-4.5 h-4.5 animate-spin text-purple-300" />
                ) : (
                  <GoogleIcon />
                )}
                <span>المتابعة باستخدام Google</span>
              </button>
            </div>
          )}

          {/* ============================================================== */}
          {/* VIEW C: CONDITIONAL SIGN-UP OTP (Only If Supabase Requires It) */}
          {/* ============================================================== */}
          {mode === 'register' && regStep === 'otp' && (
            <div
              key="auth-register-otp"
              className="w-full flex flex-col items-center animate-in fade-in duration-200"
            >
              <p className="text-[13px] text-white/55 text-center leading-relaxed mb-6">
                أرسلنا رمز تأكيد مكوناً من 6 أرقام إلى
                <span
                  dir="ltr"
                  className="block mt-1 text-white font-semibold tracking-wide"
                >
                  {regEmail.trim().toLowerCase()}
                </span>
              </p>

              <div className={`w-full mb-5 ${isShaking ? 'animate-shake' : ''}`}>
                <OtpCodeInput
                  value={signupOtp}
                  onChange={(val) => {
                    setSignupOtp(val);
                    if (inlineError) setInlineError(null);
                  }}
                  onComplete={(code) => void handleVerifySignupOtp(code)}
                  disabled={isVerifyingSignupOtp}
                  hasError={Boolean(inlineError)}
                />
              </div>

              {inlineError && (
                <div
                  role="alert"
                  className="w-full mb-4 p-3.5 rounded-2xl bg-rose-500/[0.1] border border-rose-500/25 text-rose-200 flex items-center gap-2.5 text-[13px] leading-snug animate-in fade-in duration-150"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{inlineError}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleVerifySignupOtp()}
                disabled={signupOtp.length !== 6 || isVerifyingSignupOtp}
                className={PRIMARY_CTA_CLASS}
              >
                {isVerifyingSignupOtp ? (
                  <>
                    <Loader2 className="w-4.5 h-4.5 animate-spin" />
                    <span>جاري التحقق...</span>
                  </>
                ) : (
                  'تأكيد الحساب'
                )}
              </button>

              <div className="mt-5 flex items-center justify-center">
                {signupResendCooldown > 0 ? (
                  <span className="text-[13px] text-white/45 tabular-nums">
                    إعادة إرسال الرمز بعد {signupResendCooldown} ثانية
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleResendSignupOtp}
                    disabled={isResendingSignupOtp}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 text-[13px] font-medium text-purple-300 hover:text-purple-200 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isResendingSignupOtp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>إعادة إرسال الرمز</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* VIEW D: IN-PLACE FORGOT PASSWORD (2-Step 6-Digit OTP Flow)     */}
          {/* ============================================================== */}
          {mode === 'forgot' && (
            <div
              key="auth-forgot"
              className="w-full flex flex-col animate-in fade-in duration-200"
            >
              {!forgotSentTo ? (
                /* Step 1: Enter Email */
                <form
                  onSubmit={(e) => void handleSendResetCode(e, false)}
                  noValidate
                  className={`w-full space-y-4 ${isShaking ? 'animate-shake' : ''}`}
                >
                  <p className="text-[13.5px] text-white/55 text-center leading-relaxed mb-1">
                    أدخل بريدك الإلكتروني وسنرسل لك رمز تحقق مكوناً من 6 أرقام لاستعادة كلمة السر
                  </p>

                  <div className={GLASS_INPUT_WRAPPER}>
                    <Mail className="w-[18px] h-[18px] text-white/35 group-focus-within:text-purple-400 transition-colors shrink-0 ml-3" />
                    <input
                      type="email"
                      value={forgotEmail}
                      onChange={(e) => {
                        setForgotEmail(e.target.value);
                        if (inlineError) setInlineError(null);
                      }}
                      placeholder="البريد الإلكتروني"
                      autoComplete="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      enterKeyHint="send"
                      dir={forgotEmail ? 'ltr' : 'rtl'}
                      className={`w-full h-full bg-transparent text-[15px] text-white placeholder:text-white/35 focus:outline-none ${
                        forgotEmail ? 'text-left' : 'text-right'
                      }`}
                    />
                  </div>

                  {inlineError && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-2xl bg-rose-500/[0.1] border border-rose-500/25 text-rose-200 flex items-center gap-2.5 text-[13px] leading-snug animate-in fade-in duration-150"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                      <span>{inlineError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSendingReset || !forgotEmail.trim()}
                    className={PRIMARY_CTA_CLASS}
                  >
                    {isSendingReset ? (
                      <>
                        <Loader2 className="w-4.5 h-4.5 animate-spin" />
                        <span>جاري الإرسال...</span>
                      </>
                    ) : (
                      'إرسال رمز التحقق'
                    )}
                  </button>

                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setInlineError(null);
                        setMode('login');
                      }}
                      className="min-h-[44px] px-4 text-[13.5px] font-medium text-white/60 hover:text-white transition-colors cursor-pointer"
                    >
                      العودة لتسجيل الدخول
                    </button>
                  </div>
                </form>
              ) : forgotSuccess ? (
                /* Step 3: Sleek Brief Success State */
                <div className="w-full rounded-3xl bg-white/[0.04] border border-white/[0.08] p-6 text-center space-y-3.5 animate-in fade-in zoom-in-95 duration-200">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center text-emerald-400">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-[16px] font-semibold text-white">
                      تم تحديث كلمة السر بنجاح
                    </h2>
                    <p className="text-[13px] text-white/55">
                      جاري تسجيل دخولك إلى حسابك...
                    </p>
                  </div>
                </div>
              ) : (
                /* Step 2: Enter 6-Digit Code & New Password */
                <form
                  onSubmit={(e) => void handleVerifyResetAndUpdatePassword(e)}
                  noValidate
                  className={`w-full flex flex-col space-y-4 ${isShaking ? 'animate-shake' : ''}`}
                >
                  <div className="text-center space-y-1 mb-1">
                    <p className="text-[13px] text-white/55 leading-relaxed">
                      أدخل الرمز المكون من 6 أرقام المرسل إلى:
                    </p>
                    <p
                      dir="ltr"
                      className="text-[13.5px] font-semibold text-purple-200 tracking-wide break-all"
                    >
                      {forgotSentTo}
                    </p>
                  </div>

                  {/* 6-Digit OTP Boxes */}
                  <div className="w-full">
                    <OtpCodeInput
                      value={forgotOtp}
                      onChange={(val) => {
                        setForgotOtp(val);
                        if (verifiedRecoveryEmail) setVerifiedRecoveryEmail(null);
                        if (inlineError) setInlineError(null);
                      }}
                      disabled={isVerifyingReset || isSendingReset}
                      hasError={Boolean(inlineError && verifiedRecoveryEmail !== forgotSentTo)}
                    />
                  </div>

                  {/* New Password Input + Live Strength Indicator */}
                  <div className="space-y-2">
                    <div className={GLASS_INPUT_WRAPPER}>
                      <Lock className="w-[18px] h-[18px] text-white/35 group-focus-within:text-purple-400 transition-colors shrink-0 ml-3" />
                      <input
                        type={showForgotNewPassword ? 'text' : 'password'}
                        value={forgotNewPassword}
                        onChange={(e) => {
                          setForgotNewPassword(e.target.value);
                          if (inlineError) setInlineError(null);
                        }}
                        placeholder="كلمة السر الجديدة"
                        autoComplete="new-password"
                        enterKeyHint="done"
                        disabled={isVerifyingReset}
                        dir={forgotNewPassword ? 'ltr' : 'rtl'}
                        className={`w-full h-full bg-transparent text-[15px] text-white placeholder:text-white/35 focus:outline-none ${
                          forgotNewPassword ? 'text-left' : 'text-right'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowForgotNewPassword((prev) => !prev)}
                        aria-label={showForgotNewPassword ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
                        className="min-w-[40px] min-h-[44px] -ml-2 flex items-center justify-center text-white/40 hover:text-white/80 transition-colors shrink-0 cursor-pointer"
                      >
                        {showForgotNewPassword ? (
                          <EyeOff className="w-[18px] h-[18px]" />
                        ) : (
                          <Eye className="w-[18px] h-[18px]" />
                        )}
                      </button>
                    </div>

                    {forgotNewPassword.length > 0 && (
                      <div className="px-1 flex items-center gap-2.5 animate-in fade-in duration-150">
                        <div className="flex-1 grid grid-cols-3 gap-1.5" aria-hidden="true">
                          {[1, 2, 3].map((seg) => {
                            const isActive = seg <= forgotPasswordStrength.level;
                            let segClass = 'bg-white/[0.1]';
                            if (isActive) {
                              if (forgotPasswordStrength.level === 1) {
                                segClass = 'bg-rose-500';
                              } else if (forgotPasswordStrength.level === 2) {
                                segClass = 'bg-amber-400';
                              } else {
                                segClass = 'bg-gradient-to-r from-purple-400 to-emerald-400';
                              }
                            }
                            return (
                              <span
                                key={seg}
                                className={`h-[3px] rounded-full transition-colors duration-200 ${segClass}`}
                              />
                            );
                          })}
                        </div>
                        <span
                          className={`text-[11px] font-medium shrink-0 ${
                            forgotPasswordStrength.level === 1
                              ? 'text-rose-400'
                              : forgotPasswordStrength.level === 2
                              ? 'text-amber-300'
                              : 'text-emerald-400'
                          }`}
                        >
                          {forgotNewPassword.length < 6
                            ? `${forgotPasswordStrength.label} · 6 أحرف على الأقل`
                            : forgotPasswordStrength.label}
                        </span>
                      </div>
                    )}
                  </div>

                  {inlineError && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-2xl bg-rose-500/[0.1] border border-rose-500/25 text-rose-200 flex items-center gap-2.5 text-[13px] leading-snug animate-in fade-in duration-150"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                      <span>{inlineError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={
                      isVerifyingReset ||
                      isSendingReset ||
                      forgotOtp.length !== 6 ||
                      forgotNewPassword.length < 6
                    }
                    className={PRIMARY_CTA_CLASS}
                  >
                    {isVerifyingReset ? (
                      <>
                        <Loader2 className="w-4.5 h-4.5 animate-spin" />
                        <span>جاري التحقق والتحديث...</span>
                      </>
                    ) : (
                      'تأكيد وتغيير كلمة السر'
                    )}
                  </button>

                  {/* Countdown / Resend Action */}
                  <div className="pt-1 flex flex-col items-center gap-1">
                    {resetResendCooldown > 0 ? (
                      <span className="text-[12.5px] text-white/45 py-2 tabular-nums">
                        إعادة الإرسال متاحة بعد {resetResendCooldown} ثانية
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleSendResetCode(undefined, true)}
                        disabled={isSendingReset || isVerifyingReset}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 text-[13px] font-medium text-purple-300 hover:text-purple-200 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isSendingReset ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>إعادة إرسال الرمز</span>
                      </button>
                    )}
                  </div>
                </form>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* VIEW E: SET NEW PASSWORD (On Reset Link Return)                */}
          {/* ============================================================== */}
          {mode === 'reset_password' && (
            <div
              key="auth-reset-password"
              className="w-full flex flex-col animate-in fade-in duration-200"
            >
              <form
                onSubmit={handleSaveNewPassword}
                noValidate
                className={`w-full space-y-3.5 ${isShaking ? 'animate-shake' : ''}`}
              >
                <div className={GLASS_INPUT_WRAPPER}>
                  <Lock className="w-[18px] h-[18px] text-white/35 group-focus-within:text-purple-400 transition-colors shrink-0 ml-3" />
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (inlineError) setInlineError(null);
                    }}
                    placeholder="كلمة السر الجديدة"
                    autoComplete="new-password"
                    enterKeyHint="next"
                    dir={newPassword ? 'ltr' : 'rtl'}
                    className={`w-full h-full bg-transparent text-[15px] text-white placeholder:text-white/35 focus:outline-none ${
                      newPassword ? 'text-left' : 'text-right'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
                    className="min-w-[40px] min-h-[44px] -ml-2 flex items-center justify-center text-white/40 hover:text-white/80 transition-colors shrink-0 cursor-pointer"
                  >
                    {showNewPassword ? (
                      <EyeOff className="w-[18px] h-[18px]" />
                    ) : (
                      <Eye className="w-[18px] h-[18px]" />
                    )}
                  </button>
                </div>

                <div className={GLASS_INPUT_WRAPPER}>
                  <Lock className="w-[18px] h-[18px] text-white/35 group-focus-within:text-purple-400 transition-colors shrink-0 ml-3" />
                  <input
                    type={showConfirmNewPassword ? 'text' : 'password'}
                    value={confirmNewPassword}
                    onChange={(e) => {
                      setConfirmNewPassword(e.target.value);
                      if (inlineError) setInlineError(null);
                    }}
                    placeholder="تأكيد كلمة السر الجديدة"
                    autoComplete="new-password"
                    enterKeyHint="done"
                    dir={confirmNewPassword ? 'ltr' : 'rtl'}
                    className={`w-full h-full bg-transparent text-[15px] text-white placeholder:text-white/35 focus:outline-none ${
                      confirmNewPassword ? 'text-left' : 'text-right'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmNewPassword((prev) => !prev)}
                    aria-label={showConfirmNewPassword ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
                    className="min-w-[40px] min-h-[44px] -ml-2 flex items-center justify-center text-white/40 hover:text-white/80 transition-colors shrink-0 cursor-pointer"
                  >
                    {showConfirmNewPassword ? (
                      <EyeOff className="w-[18px] h-[18px]" />
                    ) : (
                      <Eye className="w-[18px] h-[18px]" />
                    )}
                  </button>
                </div>

                {inlineError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-2xl bg-rose-500/[0.1] border border-rose-500/25 text-rose-200 flex items-center gap-2.5 text-[13px] leading-snug animate-in fade-in duration-150"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                    <span>{inlineError}</span>
                  </div>
                )}

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={isUpdatingPassword || !newPassword || !confirmNewPassword}
                    className={PRIMARY_CTA_CLASS}
                  >
                    {isUpdatingPassword ? (
                      <>
                        <Loader2 className="w-4.5 h-4.5 animate-spin" />
                        <span>جاري التحديث...</span>
                      </>
                    ) : (
                      'حفظ كلمة السر الجديدة'
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AuthModal;
