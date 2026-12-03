import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User as SupabaseAuthUser } from '@supabase/supabase-js';
import { useEva } from '../context/EvaContext';
import { getSupabaseClient, supabase as defaultSupabase } from '../lib/supabase';
import { AnimatedModal, AnimatedScreen, AnimatedSheet } from './MotionPrimitives';
import { UserAvatar } from './UserAvatar';

export interface SecurityScreenProps {
  onBack?: () => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface DeviceSummary {
  os: string;
  browser: string;
  isMobile: boolean;
}

interface BlockedProfileItem {
  id: string;
  name: string;
  username: string;
  avatar?: string;
}

interface PasswordStrengthResult {
  level: 0 | 1 | 2 | 3;
  label: string;
  hint: string;
}

function parseCurrentDevice(): DeviceSummary {
  if (typeof navigator === 'undefined') {
    return { os: 'Web', browser: 'Browser', isMobile: false };
  }
  const ua = navigator.userAgent || '';

  let os = 'جهاز غير معروف';
  let isMobile = false;

  if (/Android/i.test(ua)) {
    os = 'Android';
    isMobile = true;
  } else if (/iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    os = 'iPadOS';
    isMobile = true;
  } else if (/iPhone|iPod/i.test(ua)) {
    os = 'iOS';
    isMobile = true;
  } else if (/Windows NT/i.test(ua)) {
    os = 'Windows';
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = 'macOS';
  } else if (/CrOS/i.test(ua)) {
    os = 'ChromeOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  }

  let browser = 'متصفح الويب';
  if (/SamsungBrowser/i.test(ua)) {
    browser = 'Samsung Internet';
  } else if (/EdgA|EdgiOS|Edg\//i.test(ua)) {
    browser = 'Edge';
  } else if (/OPR\/|Opera/i.test(ua)) {
    browser = 'Opera';
  } else if (/FxiOS|Firefox/i.test(ua)) {
    browser = 'Firefox';
  } else if (/CriOS|Chrome/i.test(ua)) {
    browser = 'Chrome';
  } else if (/Safari/i.test(ua)) {
    browser = 'Safari';
  }

  return { os, browser, isMobile };
}

function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  if (!password) {
    return { level: 0, label: '', hint: 'استخدم 8 أحرف على الأقل مع أرقام ورموز' };
  }

  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (password.length < 6 || score <= 1) {
    return {
      level: 1,
      label: 'ضعيفة',
      hint: 'أضف أحرفاً كبيرة وصغيرة وأرقاماً لرفع الحماية',
    };
  }
  if (score <= 3) {
    return {
      level: 2,
      label: 'متوسطة',
      hint: 'جيدة — يمكنك إضافة رمز خاص أو زيادة الطول',
    };
  }
  return {
    level: 3,
    label: 'قوية جداً',
    hint: 'كلمة مرور قوية ومناسبة لحماية حسابك',
  };
}

function formatArabicDateTime(iso?: string | null): string {
  if (!iso) return 'غير متوفر';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'غير متوفر';
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleDateString('ar');
  }
}

function mapSupabaseAuthError(error: any, fallback: string): string {
  const raw = String(error?.message || error?.error_description || '').toLowerCase();
  if (!raw) return fallback;
  if (raw.includes('rate limit') || raw.includes('too many requests') || raw.includes('for security purposes')) {
    return 'تم تجاوز عدد المحاولات المسموح به مؤقتاً، يرجى الانتظار قليلاً ثم المحاولة مجدداً';
  }
  if (raw.includes('already been registered') || raw.includes('already exists') || raw.includes('email_exists')) {
    return 'هذا البريد الإلكتروني مستخدم بالفعل في حساب آخر';
  }
  if (raw.includes('same password') || raw.includes('different from the old password')) {
    return 'يجب أن تكون كلمة المرور الجديدة مختلفة عن كلمة المرور الحالية';
  }
  if (raw.includes('invalid email') || raw.includes('unable to validate email')) {
    return 'صيغة البريد الإلكتروني غير صالحة';
  }
  if (raw.includes('weak_password') || raw.includes('should be at least')) {
    return 'كلمة المرور ضعيفة جداً، يرجى اختيار كلمة مرور أقوى';
  }
  if (raw.includes('auth session missing') || raw.includes('not authenticated') || raw.includes('jwt')) {
    return 'يرجى تسجيل الدخول مجدداً لتنفيذ هذا الإجراء الأمني';
  }
  if (raw.includes('network') || raw.includes('fetch')) {
    return 'تعذر الاتصال بالخادم، تحقق من اتصالك بالإنترنت';
  }
  return fallback;
}

const SecurityIcons = {
  Back: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
      <path d="M5 12h14M12 5l7 7-7 7" />
    </svg>
  ),
  ShieldCheck: ({ className = 'w-6 h-6' }: { className?: string }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  ),
  ShieldAlert: ({ className = 'w-6 h-6' }: { className?: string }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  ),
  Mail: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <rect x="2" y="4" width="20" height="16" rx="3" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  ),
  KeyRound: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <path d="M2 18v3c0 .6.4 1 1 1h4v-3h3v-3h2l1.4-1.4a6.5 6.5 0 1 0-4-4Z" />
      <circle cx="16.5" cy="7.5" r=".75" fill="currentColor" />
    </svg>
  ),
  Smartphone: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <rect x="6" y="2" width="12" height="20" rx="2.5" />
      <line x1="12" y1="18" x2="12.01" y2="18" />
    </svg>
  ),
  Monitor: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <rect x="2" y="3" width="20" height="14" rx="2.5" />
      <line x1="8" y1="21" x2="16" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </svg>
  ),
  LogOutOthers: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  ),
  UserBan: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <circle cx="9" cy="7" r="4" />
      <path d="M2 21v-2a4 4 0 0 1 4-4h6" />
      <circle cx="17.5" cy="17.5" r="4" />
      <line x1="14.7" y1="14.7" x2="20.3" y2="20.3" />
    </svg>
  ),
  LockClosed: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  ),
  ShieldSpark: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="M12 8v4l2.5 2.5" />
    </svg>
  ),
  AlertTriangle: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  ),
  Eye: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  EyeOff: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
      <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
      <line x1="2" y1="2" x2="22" y2="22" />
    </svg>
  ),
  Chevron: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  ),
  Close: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  ),
  Spinner: () => (
    <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4 animate-spin">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
      <path fill="currentColor" d="M4 12a8 8 0 0 1 8-8v3a5 5 0 0 0-5 5H4Z" className="opacity-90" />
    </svg>
  ),
};

export const SecurityScreen: React.FC<SecurityScreenProps> = ({ onBack }) => {
  const {
    currentUser,
    supabaseConfig,
    showToast,
    goBack,
    registerBackHandler,
    blockedByMeIds,
    unblockUser,
    users,
    profilesMap,
  } = useEva();

  const client = useMemo(
    () => defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient(),
    [supabaseConfig]
  );

  // Real Supabase Auth User State
  const [authUser, setAuthUser] = useState<SupabaseAuthUser | null>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);

  // Sheets & Modals
  const [isEmailSheetOpen, setIsEmailSheetOpen] = useState(false);
  const [isPasswordSheetOpen, setIsPasswordSheetOpen] = useState(false);
  const [isSignOutOthersModalOpen, setIsSignOutOthersModalOpen] = useState(false);
  const [isBlockedSheetOpen, setIsBlockedSheetOpen] = useState(false);

  // Email Form State
  const [newEmail, setNewEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [isEmailSubmitting, setIsEmailSubmitting] = useState(false);
  const emailInFlightRef = useRef(false);

  // Password Form State
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isPasswordSubmitting, setIsPasswordSubmitting] = useState(false);
  const [isResetSending, setIsResetSending] = useState(false);
  const passwordInFlightRef = useRef(false);
  const resetInFlightRef = useRef(false);

  // Sign Out Others State
  const [isSigningOutOthers, setIsSigningOutOthers] = useState(false);
  const signOutOthersInFlightRef = useRef(false);

  // Blocked Users Real Hydration State
  const [hydratedBlockedProfiles, setHydratedBlockedProfiles] = useState<Record<string, BlockedProfileItem>>({});
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  const currentDevice = useMemo(() => parseCurrentDevice(), []);
  const passwordStrength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);

  const handleCloseScreen = useCallback(() => {
    if (onBack) {
      onBack();
    } else {
      goBack();
    }
  }, [onBack, goBack]);

  // Register LIFO hardware/header back handler (closes inner sheet/modal first, then SecurityScreen)
  useEffect(() => {
    if (!registerBackHandler) return;
    return registerBackHandler(() => {
      if (isSignOutOthersModalOpen) {
        if (!isSigningOutOthers) setIsSignOutOthersModalOpen(false);
        return true;
      }
      if (isEmailSheetOpen) {
        if (!isEmailSubmitting) setIsEmailSheetOpen(false);
        return true;
      }
      if (isPasswordSheetOpen) {
        if (!isPasswordSubmitting) setIsPasswordSheetOpen(false);
        return true;
      }
      if (isBlockedSheetOpen) {
        setIsBlockedSheetOpen(false);
        return true;
      }
      handleCloseScreen();
      return true;
    });
  }, [
    registerBackHandler,
    isSignOutOthersModalOpen,
    isSigningOutOthers,
    isEmailSheetOpen,
    isEmailSubmitting,
    isPasswordSheetOpen,
    isPasswordSubmitting,
    isBlockedSheetOpen,
    handleCloseScreen,
  ]);

  // Fetch 100% Real Supabase Auth Metadata
  const fetchAuthMetadata = useCallback(async () => {
    if (!client) {
      setIsLoadingAuth(false);
      return;
    }
    try {
      const { data, error } = await client.auth.getUser();
      if (!error && data?.user) {
        setAuthUser(data.user);
      } else {
        setAuthUser(null);
      }
    } catch {
      setAuthUser(null);
    } finally {
      setIsLoadingAuth(false);
    }
  }, [client]);

  useEffect(() => {
    void fetchAuthMetadata();
  }, [fetchAuthMetadata]);

  // Hydrate missing blocked user profiles from Supabase when Blocked Users sheet opens
  const blockedIdList = useMemo(() => Array.from(blockedByMeIds || []), [blockedByMeIds]);

  useEffect(() => {
    if (!isBlockedSheetOpen || blockedIdList.length === 0 || !client) return;

    const missingIds = blockedIdList.filter((uid) => {
      if (hydratedBlockedProfiles[uid]) return false;
      if (profilesMap?.[uid]) return false;
      if (users?.some((u) => String(u.id) === uid)) return false;
      return true;
    });

    if (missingIds.length === 0) return;

    let cancelled = false;
    (async () => {
      try {
        const { data } = await client
          .from('eva_users')
          .select('*')
          .in('id', missingIds);

        if (cancelled || !Array.isArray(data)) return;
        const mapUpdate: Record<string, BlockedProfileItem> = {};
        data.forEach((row: any) => {
          const uid = String(row.id || '').trim();
          if (!uid) return;
          mapUpdate[uid] = {
            id: uid,
            name: String(row.display_name || row.full_name || row.username || 'مستخدم').trim(),
            username: String(row.username || '').trim(),
            avatar: row.avatar_url || row.avatar || undefined,
          };
        });
        if (Object.keys(mapUpdate).length > 0) {
          setHydratedBlockedProfiles((prev) => ({ ...prev, ...mapUpdate }));
        }
      } catch {
        // Non-blocking fallback
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isBlockedSheetOpen, blockedIdList, client, hydratedBlockedProfiles, profilesMap, users]);

  const blockedProfiles: BlockedProfileItem[] = useMemo(() => {
    return blockedIdList.map((uid) => {
      const fromMap = profilesMap?.[uid];
      const fromUsers = users?.find((u) => String(u.id) === uid);
      const fromHydrated = hydratedBlockedProfiles[uid];
      const source = fromMap || fromUsers;
      if (source) {
        return {
          id: uid,
          name: String(source.full_name || source.name || source.username || 'مستخدم').trim(),
          username: String(source.username || '').trim(),
          avatar: source.avatar || undefined,
        };
      }
      if (fromHydrated) return fromHydrated;
      return {
        id: uid,
        name: 'حساب محظور',
        username: uid.slice(0, 8),
      };
    });
  }, [blockedIdList, profilesMap, users, hydratedBlockedProfiles]);

  // Derived Real Auth Fields
  const activeEmail = authUser?.email || currentUser?.email || '';
  const pendingNewEmail = (authUser as any)?.new_email as string | undefined;
  const isEmailVerified = Boolean(authUser?.email_confirmed_at);
  const accountCreatedAt = authUser?.created_at || currentUser?.createdAt || null;
  const lastSignInAt = authUser?.last_sign_in_at || null;

  // Submit: Update Email (Real Supabase Auth)
  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (emailInFlightRef.current) return;

    const trimmed = newEmail.trim().toLowerCase();
    setEmailError(null);

    if (!trimmed || !EMAIL_REGEX.test(trimmed)) {
      setEmailError('يرجى إدخال بريد إلكتروني صحيح');
      return;
    }
    if (activeEmail && trimmed === activeEmail.trim().toLowerCase()) {
      setEmailError('البريد المدخل مطابق لبريدك الإلكتروني الحالي');
      return;
    }
    if (!client) {
      showToast('تعذر الاتصال بخدمة المصادقة حالياً', undefined, 'error');
      return;
    }

    emailInFlightRef.current = true;
    setIsEmailSubmitting(true);
    try {
      const { data, error } = await client.auth.updateUser({ email: trimmed });
      if (error) {
        const msg = mapSupabaseAuthError(error, 'تعذر إرسال رابط تأكيد البريد الإلكتروني');
        setEmailError(msg);
        showToast(msg, undefined, 'error');
        return;
      }
      if (data?.user) {
        setAuthUser(data.user);
      } else {
        void fetchAuthMetadata();
      }
      setNewEmail('');
      setIsEmailSheetOpen(false);
      showToast('تم إرسال رابط التأكيد إلى بريدك الإلكتروني الجديد ✨', undefined, 'success');
    } catch (err) {
      const msg = mapSupabaseAuthError(err, 'حدث خطأ أثناء تحديث البريد الإلكتروني');
      setEmailError(msg);
      showToast(msg, undefined, 'error');
    } finally {
      emailInFlightRef.current = false;
      setIsEmailSubmitting(false);
    }
  };

  // Submit: Update Password (Real Supabase Auth)
  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordInFlightRef.current) return;

    setPasswordError(null);

    if (newPassword.length < 6) {
      setPasswordError('يجب أن تتكون كلمة المرور من 6 أحرف على الأقل');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('كلمتا المرور غير متطابقتين');
      return;
    }
    if (!client) {
      showToast('تعذر الاتصال بخدمة المصادقة حالياً', undefined, 'error');
      return;
    }

    passwordInFlightRef.current = true;
    setIsPasswordSubmitting(true);
    try {
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (error) {
        const msg = mapSupabaseAuthError(error, 'تعذر تحديث كلمة المرور حالياً');
        setPasswordError(msg);
        showToast(msg, undefined, 'error');
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setIsPasswordSheetOpen(false);
      showToast('تم تحديث كلمة المرور بنجاح ✨', undefined, 'success');
    } catch (err) {
      const msg = mapSupabaseAuthError(err, 'حدث خطأ أثناء تحديث كلمة المرور');
      setPasswordError(msg);
      showToast(msg, undefined, 'error');
    } finally {
      passwordInFlightRef.current = false;
      setIsPasswordSubmitting(false);
    }
  };

  // Action: Send Password Recovery Email (Real Supabase Auth)
  const handleSendPasswordReset = async () => {
    if (resetInFlightRef.current) return;
    if (!activeEmail || !EMAIL_REGEX.test(activeEmail)) {
      showToast('لا يوجد بريد إلكتروني مرتبط بحسابك لإرسال رابط الاستعادة', undefined, 'error');
      return;
    }
    if (!client) {
      showToast('تعذر الاتصال بخدمة المصادقة حالياً', undefined, 'error');
      return;
    }

    resetInFlightRef.current = true;
    setIsResetSending(true);
    try {
      const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
      const { error } = await client.auth.resetPasswordForEmail(activeEmail, {
        redirectTo,
      });
      if (error) {
        showToast(
          mapSupabaseAuthError(error, 'تعذر إرسال رابط استعادة كلمة المرور حالياً'),
          undefined,
          'error'
        );
        return;
      }
      showToast('تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني', undefined, 'success');
    } catch (err) {
      showToast(
        mapSupabaseAuthError(err, 'حدث خطأ أثناء إرسال رابط الاستعادة'),
        undefined,
        'error'
      );
    } finally {
      resetInFlightRef.current = false;
      setIsResetSending(false);
    }
  };

  // Action: Sign Out All Other Devices (Real Supabase Auth)
  const handleSignOutOthers = async () => {
    if (signOutOthersInFlightRef.current) return;
    if (!client) {
      showToast('تعذر الاتصال بخدمة المصادقة حالياً', undefined, 'error');
      return;
    }

    signOutOthersInFlightRef.current = true;
    setIsSigningOutOthers(true);
    try {
      const { error } = await client.auth.signOut({ scope: 'others' });
      if (error) {
        showToast(
          mapSupabaseAuthError(error, 'تعذر إنهاء الجلسات الأخرى، يرجى المحاولة مجدداً'),
          undefined,
          'error'
        );
        return;
      }
      setIsSignOutOthersModalOpen(false);
      showToast('تم إنهاء جميع الجلسات الأخرى بنجاح 🛡️', undefined, 'success');
    } catch (err) {
      showToast(
        mapSupabaseAuthError(err, 'حدث خطأ أثناء إنهاء الجلسات الأخرى'),
        undefined,
        'error'
      );
    } finally {
      signOutOthersInFlightRef.current = false;
      setIsSigningOutOthers(false);
    }
  };

  // Action: Unblock a user from the Blocked Users Sheet
  const handleUnblockUser = async (uid: string) => {
    if (unblockingId) return;
    setUnblockingId(uid);
    try {
      await unblockUser(uid);
    } finally {
      setUnblockingId(null);
    }
  };

  const openEmailSheet = () => {
    setEmailError(null);
    setNewEmail('');
    setIsEmailSheetOpen(true);
  };

  const openPasswordSheet = () => {
    setPasswordError(null);
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setIsPasswordSheetOpen(true);
  };

  return (
    <AnimatedScreen
      transitionKey="bisho-security-screen"
      direction="push"
      className="fixed inset-0 z-[60] w-full h-[100dvh] bg-[#F6F6F9] dark:bg-[#000000] text-[#09090B] dark:text-white overflow-y-auto scroll-container transition-colors duration-200"
    >
      <div dir="rtl" className="max-w-xl mx-auto w-full min-h-full flex flex-col">
        {/* 1. Sticky Frosted Dual-Theme Header */}
        <header className="sticky top-0 z-20 h-14 px-4 bg-white/90 dark:bg-[#000000]/85 backdrop-blur-xl border-b border-zinc-200/80 dark:border-white/[0.06] flex items-center justify-between transition-colors">
          <button
            type="button"
            onClick={handleCloseScreen}
            aria-label="رجوع"
            className="w-9 h-9 rounded-full bg-[#F4F4F8] dark:bg-white/[0.05] text-[#09090B] dark:text-white flex items-center justify-center active:scale-[0.95] transition-transform duration-150 cursor-pointer hover:bg-zinc-200/70 dark:hover:bg-white/[0.09]"
          >
            <SecurityIcons.Back />
          </button>

          <h1 className="text-[17px] font-bold text-[#09090B] dark:text-white tracking-tight">
            الأمان
          </h1>

          <div className="w-9" aria-hidden="true" />
        </header>

        <main className="w-full flex-1">
          {/* 2. Account Security & Ownership Hero Card */}
          <section className="mx-4 mt-4 p-4 rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.08] shadow-xs dark:shadow-none relative overflow-hidden transition-colors">
            {/* Subtle Ambient Top Glow */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute -top-12 -right-10 w-44 h-44 rounded-full blur-3xl opacity-25 dark:opacity-20 ${
                isEmailVerified
                  ? 'bg-gradient-to-br from-[#10B981] via-[#7C3AED] to-transparent'
                  : 'bg-gradient-to-br from-amber-500 via-[#C026D3] to-transparent'
              }`}
            />

            {isLoadingAuth ? (
              <div className="animate-pulse space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-[15px] bg-zinc-200 dark:bg-white/[0.08]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-36 rounded-md bg-zinc-200 dark:bg-white/[0.08]" />
                    <div className="h-3 w-24 rounded-md bg-zinc-100 dark:bg-white/[0.05]" />
                  </div>
                </div>
                <div className="h-3 w-full rounded-md bg-zinc-100 dark:bg-white/[0.05]" />
                <div className="h-3 w-4/5 rounded-md bg-zinc-100 dark:bg-white/[0.05]" />
                <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-zinc-100 dark:border-white/[0.06]">
                  <div className="h-11 rounded-xl bg-zinc-100 dark:bg-white/[0.04]" />
                  <div className="h-11 rounded-xl bg-zinc-100 dark:bg-white/[0.04]" />
                </div>
              </div>
            ) : (
              <div className="relative z-10">
                {/* Top Status Row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-[15px] flex items-center justify-center shrink-0 border ${
                        isEmailVerified
                          ? 'bg-emerald-500/12 border-emerald-500/25 text-emerald-600 dark:text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.18)]'
                          : 'bg-amber-500/12 border-amber-500/25 text-amber-600 dark:text-amber-400 shadow-[0_0_18px_rgba(245,158,11,0.16)]'
                      }`}
                    >
                      {isEmailVerified ? (
                        <SecurityIcons.ShieldCheck className="w-[22px] h-[22px]" />
                      ) : (
                        <SecurityIcons.ShieldAlert className="w-[22px] h-[22px]" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <h2 className="text-[15.5px] font-bold text-[#09090B] dark:text-white leading-snug">
                        {isEmailVerified ? 'حسابك محمي وموثّق' : 'توثيق البريد مطلوب'}
                      </h2>
                      <p
                        dir="ltr"
                        className="text-[12px] text-zinc-500 dark:text-zinc-400 truncate text-right mt-0.5 font-medium"
                      >
                        {activeEmail || 'لا يوجد بريد مرتبط'}
                      </p>
                    </div>
                  </div>

                  {isEmailVerified ? (
                    <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                      <span>موثّق</span>
                      <span aria-hidden="true">✓</span>
                    </span>
                  ) : (
                    <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                      غير موثّق
                    </span>
                  )}
                </div>

                {/* Reassurance Text */}
                <p className="mt-3 text-[12.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                  ملكية حسابك في{' '}
                  <span dir="ltr" className="inline-block font-bold tracking-wider text-[#09090B] dark:text-white">
                    вιѕн
                    <span className="bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] bg-clip-text text-transparent">
                      σ
                    </span>
                  </span>{' '}
                  مرتبطة ومشفّرة ببريدك الإلكتروني، ولا يمكن نقلها أو تعديلها دون تأكيدك المباشر.
                </p>

                {/* 2-Column Real Auth Metadata Strip */}
                <div className="grid grid-cols-2 gap-2.5 mt-3.5 pt-3.5 border-t border-zinc-100 dark:border-white/[0.06]">
                  <div className="rounded-[14px] px-3 py-2.5 bg-[#F6F6F9] dark:bg-white/[0.03] border border-zinc-200/60 dark:border-white/[0.05]">
                    <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      تاريخ إنشاء الحساب
                    </span>
                    <span className="block mt-0.5 text-[12px] font-semibold text-[#09090B] dark:text-zinc-100 truncate">
                      {formatArabicDateTime(accountCreatedAt)}
                    </span>
                  </div>

                  <div className="rounded-[14px] px-3 py-2.5 bg-[#F6F6F9] dark:bg-white/[0.03] border border-zinc-200/60 dark:border-white/[0.05]">
                    <span className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      آخر تسجيل دخول
                    </span>
                    <span className="block mt-0.5 text-[12px] font-semibold text-[#09090B] dark:text-zinc-100 truncate">
                      {formatArabicDateTime(lastSignInAt)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 3. Credentials & Ownership Section */}
          <h3 className="px-5 mt-5 mb-2 text-[12px] font-semibold text-zinc-500 tracking-wide">
            بيانات الدخول والملكية
          </h3>
          <section className="mx-4 rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs dark:shadow-none divide-y divide-zinc-100 dark:divide-white/[0.05] overflow-hidden transition-colors">
            {/* Row 1: Email */}
            <button
              type="button"
              onClick={openEmailSheet}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-right active:bg-zinc-100/80 dark:active:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-[12px] bg-purple-50 text-[#C026D3] border border-purple-100 dark:bg-gradient-to-br dark:from-purple-500/15 dark:to-fuchsia-500/10 dark:border-fuchsia-400/15 dark:text-[#E879F9] flex items-center justify-center shrink-0">
                  <SecurityIcons.Mail />
                </div>
                <div className="flex flex-col text-right min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[14.5px] font-semibold text-[#09090B] dark:text-zinc-100 leading-snug">
                      البريد الإلكتروني
                    </span>
                    {isEmailVerified && (
                      <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                        موثّق
                      </span>
                    )}
                  </div>
                  <span
                    dir="ltr"
                    className="text-[12px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate text-right"
                  >
                    {activeEmail || 'إضافة أو تحديث البريد الإلكتروني'}
                  </span>
                  {pendingNewEmail && (
                    <span className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5 truncate">
                      بانتظار تأكيد: {pendingNewEmail}
                    </span>
                  )}
                </div>
              </div>
              <SecurityIcons.Chevron />
            </button>

            {/* Row 2: Password */}
            <button
              type="button"
              onClick={openPasswordSheet}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-right active:bg-zinc-100/80 dark:active:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-[12px] bg-purple-50 text-[#C026D3] border border-purple-100 dark:bg-gradient-to-br dark:from-purple-500/15 dark:to-fuchsia-500/10 dark:border-fuchsia-400/15 dark:text-[#E879F9] flex items-center justify-center shrink-0">
                  <SecurityIcons.KeyRound />
                </div>
                <div className="flex flex-col text-right min-w-0">
                  <span className="text-[14.5px] font-semibold text-[#09090B] dark:text-zinc-100 leading-snug">
                    كلمة المرور
                  </span>
                  <span className="text-[12px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug line-clamp-1">
                    تحديث كلمة المرور لتقوية حماية حسابك
                  </span>
                </div>
              </div>
              <SecurityIcons.Chevron />
            </button>
          </section>

          {/* 4. Active Session & Anti-Theft Control */}
          <h3 className="px-5 mt-5 mb-2 text-[12px] font-semibold text-zinc-500 tracking-wide">
            الجلسات وحماية ضد السرقة
          </h3>
          <section className="mx-4 rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs dark:shadow-none divide-y divide-zinc-100 dark:divide-white/[0.05] overflow-hidden transition-colors">
            {/* Row 1: Current Device (Real navigator.userAgent) */}
            <div className="px-4 py-3.5 flex items-center justify-between gap-3 select-none">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-[12px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
                  {currentDevice.isMobile ? (
                    <SecurityIcons.Smartphone />
                  ) : (
                    <SecurityIcons.Monitor />
                  )}
                </div>
                <div className="flex flex-col text-right min-w-0">
                  <span
                    dir="ltr"
                    className="text-[14px] font-semibold text-[#09090B] dark:text-zinc-100 leading-snug text-right truncate"
                  >
                    {currentDevice.os} · {currentDevice.browser}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-emerald-600 dark:text-emerald-400 mt-0.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.75)] shrink-0" />
                    <span>نشط الآن (هذا الجهاز)</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Row 2: Sign Out All Other Devices */}
            <button
              type="button"
              onClick={() => setIsSignOutOthersModalOpen(true)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-right active:bg-rose-50/70 dark:active:bg-rose-500/[0.06] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-[12px] bg-rose-50 text-[#F43F5E] border border-rose-200/70 dark:bg-rose-500/10 dark:border-rose-500/20 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <SecurityIcons.LogOutOthers />
                </div>
                <div className="flex flex-col text-right min-w-0">
                  <span className="text-[14.5px] font-semibold text-[#F43F5E] dark:text-rose-400 leading-snug">
                    تسجيل الخروج من جميع الأجهزة الأخرى
                  </span>
                  <span className="text-[12px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                    إذا شككت أن شخصاً آخر يملك دخولاً لحسابك، اطرده فوراً من كل الأجهزة الأخرى
                  </span>
                </div>
              </div>
              <SecurityIcons.Chevron />
            </button>

            {/* Row 3: Blocked Accounts */}
            <button
              type="button"
              onClick={() => setIsBlockedSheetOpen(true)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-right active:bg-zinc-100/80 dark:active:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-[12px] bg-purple-50 text-[#C026D3] border border-purple-100 dark:bg-gradient-to-br dark:from-purple-500/15 dark:to-fuchsia-500/10 dark:border-fuchsia-400/15 dark:text-[#E879F9] flex items-center justify-center shrink-0">
                  <SecurityIcons.UserBan />
                </div>
                <div className="flex flex-col text-right min-w-0">
                  <span className="text-[14.5px] font-semibold text-[#09090B] dark:text-zinc-100 leading-snug">
                    الحسابات المحظورة
                  </span>
                  <span className="text-[12px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug line-clamp-1">
                    إدارة الحسابات المحظورة وإلغاء الحظر في أي وقت
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {blockedIdList.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-zinc-100 dark:bg-white/[0.08] text-zinc-600 dark:text-zinc-300">
                    {blockedIdList.length}
                  </span>
                )}
                <SecurityIcons.Chevron />
              </div>
            </button>
          </section>

          {/* 5. Security & Anti-Theft Guide Card */}
          <section className="mx-4 mt-5 mb-24 p-4 rounded-[22px] space-y-3 bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs dark:shadow-none transition-colors">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-[10px] bg-gradient-to-tr from-[#7C3AED]/15 via-[#C026D3]/15 to-[#F472B6]/15 border border-[#C026D3]/20 text-[#C026D3] dark:text-[#E879F9] flex items-center justify-center shrink-0">
                <SecurityIcons.ShieldCheck className="w-4 h-4" />
              </div>
              <h3 className="text-[14px] font-bold text-[#09090B] dark:text-white">
                كيف يحمي{' '}
                <span dir="ltr" className="inline-block font-bold tracking-wider">
                  вιѕн
                  <span className="bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] bg-clip-text text-transparent">
                    σ
                  </span>
                </span>{' '}
                حسابك من السرقة؟
              </h3>
            </div>

            <ul className="space-y-2.5">
              <li className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                <span className="mt-0.5 w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <SecurityIcons.LockClosed />
                </span>
                <span>
                  <strong className="font-semibold text-[#09090B] dark:text-zinc-100">
                    حماية ملكية الحساب (Email Lock):
                  </strong>{' '}
                  لا يمكن تغيير البريد أو نقل الملكية إلا بتأكيد مباشر من بريدك الإلكتروني الموثّق.
                </span>
              </li>

              <li className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                <span className="mt-0.5 w-6 h-6 rounded-lg bg-purple-500/10 text-[#C026D3] dark:text-[#E879F9] flex items-center justify-center shrink-0">
                  <SecurityIcons.ShieldSpark />
                </span>
                <span>
                  <strong className="font-semibold text-[#09090B] dark:text-zinc-100">
                    جلسات مشفّرة وآمنة:
                  </strong>{' '}
                  يمكنك طرد أي جهاز آخر بضغطة واحدة مع إبقاء جهازك الحالي متصلاً بأمان.
                </span>
              </li>

              <li className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                <span className="mt-0.5 w-6 h-6 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <SecurityIcons.AlertTriangle />
                </span>
                <span>
                  <strong className="font-semibold text-[#09090B] dark:text-zinc-100">
                    قاعدة ذهبية ضد السرقة:
                  </strong>{' '}
                  لا تشارك كلمة مرورك أو روابط التأكيد مع أي شخص — فريق{' '}
                  <span dir="ltr" className="inline-block font-bold text-[#09090B] dark:text-white">
                    вιѕн
                    <span className="bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] bg-clip-text text-transparent">
                      σ
                    </span>
                  </span>{' '}
                  لن يطلبها منك أبداً.
                </span>
              </li>
            </ul>
          </section>
        </main>
      </div>

      {/* SHEET 1: Change Email Sheet */}
      <AnimatedSheet
        isOpen={isEmailSheetOpen}
        onClose={() => {
          if (!isEmailSubmitting) setIsEmailSheetOpen(false);
        }}
        ariaLabel="تغيير البريد الإلكتروني"
        panelClassName="bg-white dark:bg-[#0B0B0F] border-t border-zinc-200/80 dark:border-white/[0.08] rounded-t-[28px] px-5 pt-3 pb-7 shadow-2xl"
      >
        <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-white/20 mx-auto mb-4" />
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[16.5px] font-bold text-[#09090B] dark:text-white">
            تغيير البريد الإلكتروني
          </h3>
          <button
            type="button"
            disabled={isEmailSubmitting}
            onClick={() => setIsEmailSheetOpen(false)}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300 flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          >
            <SecurityIcons.Close />
          </button>
        </div>

        <p className="text-[12.5px] leading-relaxed text-zinc-600 dark:text-zinc-400 mb-4">
          لحماية ملكية حسابك، سيتم إرسال رابط تأكيد إلى بريدك الجديد ولن يتغير البريد إلا بعد فتح الرابط.
        </p>

        {activeEmail && (
          <div className="mb-3.5 px-3.5 py-2.5 rounded-[14px] bg-[#F6F6F9] dark:bg-white/[0.04] border border-zinc-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2">
            <span className="text-[11.5px] text-zinc-500 dark:text-zinc-400 shrink-0">
              البريد الحالي
            </span>
            <span dir="ltr" className="text-[12.5px] font-semibold text-[#09090B] dark:text-zinc-200 truncate">
              {activeEmail}
            </span>
          </div>
        )}

        <form onSubmit={handleEmailSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor="bisho-new-email"
              className="block text-[12px] font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5"
            >
              البريد الإلكتروني الجديد
            </label>
            <input
              id="bisho-new-email"
              type="email"
              dir="ltr"
              autoComplete="email"
              value={newEmail}
              onChange={(e) => {
                setNewEmail(e.target.value);
                if (emailError) setEmailError(null);
              }}
              placeholder="name@example.com"
              className="w-full h-12 px-4 rounded-[15px] bg-[#F6F6F9] dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.1] text-[#09090B] dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-600 text-[14px] text-left focus:outline-none focus:border-[#C026D3] dark:focus:border-[#E879F9] transition-colors"
            />
            {emailError && (
              <p className="mt-1.5 text-[12px] font-medium text-[#F43F5E] dark:text-rose-400">
                {emailError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isEmailSubmitting || !newEmail.trim()}
            className="w-full h-12 rounded-[16px] bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white font-bold text-[14.5px] shadow-[0_8px_24px_rgba(192,38,211,0.32)] flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {isEmailSubmitting ? (
              <>
                <SecurityIcons.Spinner />
                <span>جارٍ الإرسال...</span>
              </>
            ) : (
              <span>إرسال رابط التأكيد</span>
            )}
          </button>
        </form>
      </AnimatedSheet>

      {/* SHEET 2: Change Password Sheet */}
      <AnimatedSheet
        isOpen={isPasswordSheetOpen}
        onClose={() => {
          if (!isPasswordSubmitting) setIsPasswordSheetOpen(false);
        }}
        ariaLabel="تغيير كلمة المرور"
        panelClassName="bg-white dark:bg-[#0B0B0F] border-t border-zinc-200/80 dark:border-white/[0.08] rounded-t-[28px] px-5 pt-3 pb-7 shadow-2xl"
      >
        <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-white/20 mx-auto mb-4" />
        <div className="flex items-center justify-between mb-3.5">
          <h3 className="text-[16.5px] font-bold text-[#09090B] dark:text-white">
            تغيير كلمة المرور
          </h3>
          <button
            type="button"
            disabled={isPasswordSubmitting}
            onClick={() => setIsPasswordSheetOpen(false)}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300 flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          >
            <SecurityIcons.Close />
          </button>
        </div>

        <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
          {/* New Password Input */}
          <div>
            <label
              htmlFor="bisho-new-password"
              className="block text-[12px] font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5"
            >
              كلمة المرور الجديدة
            </label>
            <div className="relative">
              <input
                id="bisho-new-password"
                type={showNewPassword ? 'text' : 'password'}
                dir="ltr"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
                placeholder="••••••••"
                className="w-full h-12 pl-12 pr-4 rounded-[15px] bg-[#F6F6F9] dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.1] text-[#09090B] dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-600 text-[14px] text-left focus:outline-none focus:border-[#C026D3] dark:focus:border-[#E879F9] transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                aria-label={showNewPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white cursor-pointer"
              >
                {showNewPassword ? <SecurityIcons.EyeOff /> : <SecurityIcons.Eye />}
              </button>
            </div>

            {/* Live 3-Segment Password Strength Meter */}
            <div className="mt-2.5">
              <div className="grid grid-cols-3 gap-1.5">
                {[1, 2, 3].map((segment) => {
                  const active = passwordStrength.level >= segment;
                  const segColor =
                    passwordStrength.level === 1
                      ? 'bg-[#F43F5E]'
                      : passwordStrength.level === 2
                        ? 'bg-amber-500'
                        : 'bg-[#10B981]';
                  return (
                    <div
                      key={segment}
                      className={`h-1.5 rounded-full transition-colors duration-200 ${
                        active ? segColor : 'bg-zinc-200 dark:bg-white/[0.09]'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px]">
                <span className="text-zinc-500 dark:text-zinc-400">{passwordStrength.hint}</span>
                {passwordStrength.label && (
                  <span
                    className={`font-bold shrink-0 ${
                      passwordStrength.level === 1
                        ? 'text-[#F43F5E] dark:text-rose-400'
                        : passwordStrength.level === 2
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {passwordStrength.label}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Confirm Password Input */}
          <div>
            <label
              htmlFor="bisho-confirm-password"
              className="block text-[12px] font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5"
            >
              تأكيد كلمة المرور الجديدة
            </label>
            <div className="relative">
              <input
                id="bisho-confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                dir="ltr"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
                placeholder="••••••••"
                className="w-full h-12 pl-12 pr-4 rounded-[15px] bg-[#F6F6F9] dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.1] text-[#09090B] dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-600 text-[14px] text-left focus:outline-none focus:border-[#C026D3] dark:focus:border-[#E879F9] transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={showConfirmPassword ? 'إخفاء تأكيد كلمة المرور' : 'إظهار تأكيد كلمة المرور'}
                className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white cursor-pointer"
              >
                {showConfirmPassword ? <SecurityIcons.EyeOff /> : <SecurityIcons.Eye />}
              </button>
            </div>
          </div>

          {passwordError && (
            <p className="text-[12px] font-medium text-[#F43F5E] dark:text-rose-400">
              {passwordError}
            </p>
          )}

          <button
            type="submit"
            disabled={isPasswordSubmitting || !newPassword || !confirmPassword}
            className="w-full h-12 rounded-[16px] bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white font-bold text-[14.5px] shadow-[0_8px_24px_rgba(192,38,211,0.32)] flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {isPasswordSubmitting ? (
              <>
                <SecurityIcons.Spinner />
                <span>جارٍ التحديث...</span>
              </>
            ) : (
              <span>تحديث كلمة المرور</span>
            )}
          </button>

          {/* Subtle Password Recovery Button */}
          <div className="pt-1 text-center">
            <button
              type="button"
              disabled={isResetSending || !activeEmail}
              onClick={handleSendPasswordReset}
              className="text-[12.5px] font-semibold text-[#C026D3] dark:text-[#E879F9] hover:opacity-80 active:scale-95 transition-all disabled:opacity-45 cursor-pointer py-1.5 px-3"
            >
              {isResetSending
                ? 'جارٍ إرسال رابط الاستعادة...'
                : 'نسيت كلمة المرور؟ إرسال رابط استعادة لبريدك'}
            </button>
          </div>
        </form>
      </AnimatedSheet>

      {/* MODAL 3: Confirm Sign Out All Other Devices */}
      <AnimatedModal
        isOpen={isSignOutOthersModalOpen}
        onClose={() => {
          if (!isSigningOutOthers) setIsSignOutOthersModalOpen(false);
        }}
        variant="dialog"
        panelClassName="bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.08] rounded-[26px] p-5 shadow-2xl"
      >
        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-[16px] bg-rose-50 dark:bg-rose-500/12 border border-rose-200/80 dark:border-rose-500/25 text-[#F43F5E] dark:text-rose-400 flex items-center justify-center mb-3.5">
            <SecurityIcons.LogOutOthers />
          </div>

          <h3 className="text-[16.5px] font-bold text-[#09090B] dark:text-white">
            إنهاء جميع الجلسات الأخرى؟
          </h3>
          <p className="mt-2 text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-400">
            سيتم تسجيل خروج حسابك فوراً من كل الهواتف والمتصفحات الأخرى، بينما سيبقى هذا الجهاز متصلاً بشكل طبيعي.
          </p>

          <div className="w-full grid grid-cols-2 gap-2.5 mt-5">
            <button
              type="button"
              disabled={isSigningOutOthers}
              onClick={() => setIsSignOutOthersModalOpen(false)}
              className="h-11 rounded-[14px] bg-[#F4F4F8] dark:bg-white/[0.06] text-[#09090B] dark:text-zinc-200 font-semibold text-[13.5px] active:scale-[0.97] transition-transform cursor-pointer disabled:opacity-50"
            >
              إلغاء
            </button>

            <button
              type="button"
              disabled={isSigningOutOthers}
              onClick={handleSignOutOthers}
              className="h-11 rounded-[14px] bg-[#F43F5E] hover:bg-rose-600 text-white font-bold text-[13.5px] shadow-[0_6px_18px_rgba(244,63,94,0.3)] flex items-center justify-center gap-1.5 active:scale-[0.97] transition-all cursor-pointer disabled:opacity-60"
            >
              {isSigningOutOthers ? (
                <>
                  <SecurityIcons.Spinner />
                  <span>جارٍ الإنهاء...</span>
                </>
              ) : (
                <span>طرد الأجهزة الأخرى</span>
              )}
            </button>
          </div>
        </div>
      </AnimatedModal>

      {/* SHEET 4: Real Blocked Accounts Manager */}
      <AnimatedSheet
        isOpen={isBlockedSheetOpen}
        onClose={() => setIsBlockedSheetOpen(false)}
        ariaLabel="الحسابات المحظورة"
        panelClassName="bg-white dark:bg-[#0B0B0F] border-t border-zinc-200/80 dark:border-white/[0.08] rounded-t-[28px] px-5 pt-3 pb-7 max-h-[82dvh] flex flex-col shadow-2xl"
      >
        <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-white/20 mx-auto mb-4 shrink-0" />
        <div className="flex items-center justify-between mb-3.5 shrink-0">
          <div className="flex items-center gap-2">
            <h3 className="text-[16.5px] font-bold text-[#09090B] dark:text-white">
              الحسابات المحظورة
            </h3>
            {blockedProfiles.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-zinc-100 dark:bg-white/[0.08] text-zinc-600 dark:text-zinc-300">
                {blockedProfiles.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setIsBlockedSheetOpen(false)}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300 flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          >
            <SecurityIcons.Close />
          </button>
        </div>

        <div className="overflow-y-auto scroll-container flex-1 -mx-1 px-1">
          {blockedProfiles.length === 0 ? (
            <div className="py-10 flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-[16px] bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3">
                <SecurityIcons.ShieldCheck className="w-6 h-6" />
              </div>
              <p className="text-[14.5px] font-semibold text-[#09090B] dark:text-white">
                لا توجد حسابات محظورة حالياً
              </p>
              <p className="mt-1 text-[12.5px] text-zinc-500 dark:text-zinc-400 max-w-xs">
                أي حساب تقوم بحظره سيظهر هنا ويمكنك إلغاء حظره في أي وقت.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
              {blockedProfiles.map((profile) => {
                const isBusy = unblockingId === profile.id;
                return (
                  <div
                    key={profile.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        userId={profile.id}
                        avatarUrl={profile.avatar}
                        name={profile.name}
                        size="sm"
                        clickable={false}
                        hideLevelBadge
                      />
                      <div className="min-w-0 text-right">
                        <p className="text-[14px] font-semibold text-[#09090B] dark:text-zinc-100 truncate">
                          {profile.name}
                        </p>
                        {profile.username && (
                          <p dir="ltr" className="text-[12px] text-zinc-500 dark:text-zinc-400 truncate text-right">
                            @{profile.username}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(unblockingId)}
                      onClick={() => handleUnblockUser(profile.id)}
                      className="px-3.5 h-8 rounded-[11px] bg-[#F4F4F8] dark:bg-white/[0.07] hover:bg-zinc-200/80 dark:hover:bg-white/[0.12] text-[#09090B] dark:text-white text-[12px] font-semibold shrink-0 active:scale-95 transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                    >
                      {isBusy ? (
                        <>
                          <SecurityIcons.Spinner />
                          <span>جارٍ...</span>
                        </>
                      ) : (
                        <span>إلغاء الحظر</span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </AnimatedSheet>
    </AnimatedScreen>
  );
};

export default SecurityScreen;
