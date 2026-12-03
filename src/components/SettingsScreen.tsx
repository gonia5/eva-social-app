import React, { useState } from 'react';
import { useEva } from '../context/EvaContext';
import { useAuth } from '../context/AuthContext';
import { EditProfileModal } from './EditProfileModal';
import NotificationSettings from './NotificationSettings';
import { SecurityScreen } from './SecurityScreen';
import { TermsAndGuidelinesScreen } from './TermsAndGuidelinesScreen';
import { AboutAppScreen } from './AboutAppScreen';
import { LevelBadge } from './LevelBadge';
import { DEFAULT_USER_AVATAR_SVG, getAvatarOrDefault } from '../lib/normalize';
import { checkIsDevAccount } from '../lib/devQaSandbox';
import { isFounderAccount } from './FounderBadge';
import { triggerWelcomeIntroPreview } from '../lib/welcomeIntro';

// 1. MODERN SVG ICONS (Clean, crisp 1.9 stroke weight)
const Icons = {
  Back: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
      <path d="M5 12h14M12 5l7 7-7 7" />
    </svg>
  ),
  EditPencil: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  ),
  Lock: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  ),
  ShieldLock: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <rect x="9" y="11" width="6" height="5" rx="1" />
      <path d="M10.5 11V9.5a1.5 1.5 0 0 1 3 0V11" />
    </svg>
  ),
  Activity: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
    </svg>
  ),
  Bell: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h14s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  ),
  Sun: ({ className = 'w-[18px] h-[18px]' }: { className?: string }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" />
      <line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" />
      <line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </svg>
  ),
  Moon: ({ className = 'w-[18px] h-[18px]' }: { className?: string }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  ),
  Globe: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <circle cx="12" cy="12" r="10" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  ),
  Help: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  ),
  FileText: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <line x1="10" y1="9" x2="8" y2="9" />
    </svg>
  ),
  Info: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  ),
  Logout: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  ),
  Chevron: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  ),
  TerminalFlask: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <path d="M9 3h6" />
      <path d="M10 3v6.5L5.2 18a2 2 0 0 0 1.7 3h10.2a2 2 0 0 0 1.7-3L14 9.5V3" />
      <path d="M8.5 14h7" />
    </svg>
  ),
  CinematicSpark: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]">
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
      <path d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z" />
    </svg>
  ),
};

type IconTone = 'default' | 'emerald' | 'rose';

interface SettingRowProps {
  icon: React.ReactNode;
  iconTone?: IconTone;
  title: string;
  titleTone?: 'default' | 'rose';
  subtitle?: string;
  valueLabel?: string;
  trailingBadge?: React.ReactNode;
  isToggle?: boolean;
  toggleState?: boolean;
  onToggle?: () => void;
  onClick?: () => void;
  disabled?: boolean;
  hideChevron?: boolean;
}

export interface SettingsScreenProps {
  onBack?: () => void;
  onEditProfile?: () => void;
}

const ICON_BADGE_CLASSES: Record<IconTone, string> = {
  default:
    'bg-[#F4F4F8] border border-zinc-200/70 text-[#9333EA] dark:bg-white/[0.06] dark:border-white/[0.07] dark:text-[#E879F9]',
  emerald:
    'bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:bg-emerald-500/12 dark:border-emerald-500/20 dark:text-emerald-400',
  rose:
    'bg-rose-500/10 border border-rose-500/20 text-rose-500 dark:bg-rose-500/12 dark:border-rose-500/20 dark:text-rose-400',
};

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ onBack, onEditProfile }) => {
  const {
    currentUser,
    session: evaSession,
    logout,
    isLoggingOut,
    showToast,
    theme,
    setTheme,
    toggleTheme,
    openDevLab,
    goBack,
    updateOnlineStatusPreference,
    updatePrivateAccountPreference,
  } = useEva();
  const { session: authSession } = useAuth();

  // STRICT ACCOUNT GATE: inspects all user & session fields
  const activeSessionEmail = authSession?.user?.email || evaSession?.user?.email || currentUser?.email;
  const isDevAccount = checkIsDevAccount(currentUser, authSession || evaSession);
  const normalizedRole = String(currentUser?.role || '').trim().toLowerCase();
  const isFounderOrAdmin =
    isDevAccount ||
    isFounderAccount(currentUser ? { ...currentUser, email: activeSessionEmail } : null) ||
    normalizedRole === 'founder' ||
    normalizedRole === 'admin' ||
    Boolean((currentUser as any)?.is_admin);

  const [isTogglingPrivacy, setIsTogglingPrivacy] = useState(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isNotificationsSettingsOpen, setIsNotificationsSettingsOpen] = useState(false);
  const [isSecurityOpen, setIsSecurityOpen] = useState(false);
  const [isTermsOpen, setIsTermsOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);

  const navigate = (target: number | string) => {
    if (target === -1) {
      if (onBack) {
        onBack();
      } else {
        goBack();
      }
    } else if (target === '/edit-profile') {
      if (onEditProfile) {
        onEditProfile();
      } else {
        setIsEditProfileOpen(true);
      }
    } else if (target === '/settings/notifications') {
      setIsNotificationsSettingsOpen(true);
    } else if (target === '/settings/security') {
      setIsSecurityOpen(true);
    } else if (target === '/settings/terms') {
      setIsTermsOpen(true);
    } else if (target === '/settings/about') {
      setIsAboutOpen(true);
    }
  };

  const handleSelectTheme = (nextTheme: 'dark' | 'light') => {
    if (theme === nextTheme) return;
    if (setTheme) {
      setTheme(nextTheme);
    } else {
      toggleTheme();
    }
  };

  const handleLogout = async () => {
    if (isLoggingOut) return;
    try {
      await logout();
      showToast('تم تسجيل الخروج بنجاح', undefined, 'info');
    } catch {
      showToast('حدث خطأ أثناء تسجيل الخروج، يرجى المحاولة مجدداً', undefined, 'error');
    }
  };

  if (isNotificationsSettingsOpen) {
    return <NotificationSettings onBack={() => setIsNotificationsSettingsOpen(false)} />;
  }

  const displayName = String(
    currentUser?.full_name || currentUser?.name || currentUser?.username || 'حسابك'
  ).trim();
  const cleanHandle = String(currentUser?.username || currentUser?.handle || '')
    .replace(/^@+/, '')
    .trim();
  const avatarSrc = getAvatarOrDefault(
    currentUser?.avatar || (currentUser as any)?.avatar_url,
    displayName,
    currentUser?.id
  );

  // Reusable ultra-clean dual-theme row component
  const SettingRow: React.FC<SettingRowProps> = ({
    icon,
    iconTone = 'default',
    title,
    titleTone = 'default',
    subtitle,
    valueLabel,
    trailingBadge,
    isToggle,
    toggleState,
    onToggle,
    onClick,
    disabled,
    hideChevron,
  }) => (
    <div
      onClick={disabled ? undefined : isToggle ? onToggle : onClick}
      className={`px-4 py-3.5 flex items-center justify-between gap-3 active:bg-zinc-100/80 dark:active:bg-white/[0.04] transition-colors cursor-pointer select-none ${
        disabled ? 'opacity-55 pointer-events-none' : ''
      }`}
    >
      {/* Right (Translucent Glass Icon Badge + 2-Line Stack) */}
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className={`w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0 transition-colors ${ICON_BADGE_CLASSES[iconTone]}`}
        >
          {icon}
        </div>
        <div className="flex flex-col text-right min-w-0">
          <span
            className={`text-[14.5px] font-semibold leading-snug truncate ${
              titleTone === 'rose'
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-[#09090B] dark:text-zinc-100'
            }`}
          >
            {title}
          </span>
          {subtitle && (
            <span className="text-[12px] text-zinc-500 mt-0.5 leading-snug line-clamp-1">
              {subtitle}
            </span>
          )}
        </div>
      </div>

      {/* Left (Minimalist Spring Switch OR Value/Badge + Chevron) */}
      {isToggle ? (
        <button
          type="button"
          dir="ltr"
          role="switch"
          aria-checked={Boolean(toggleState)}
          aria-label={title}
          onClick={(e) => {
            e.stopPropagation();
            onToggle?.();
          }}
          className={`w-[46px] h-[26px] rounded-full p-[3px] flex items-center transition-all duration-300 ease-out cursor-pointer shrink-0 focus:outline-none ${
            toggleState
              ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] shadow-[0_0_12px_rgba(192,38,211,0.38)]'
              : 'bg-zinc-300 dark:bg-white/[0.12]'
          }`}
        >
          <span
            className={`pointer-events-none block w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
              toggleState ? 'translate-x-[20px]' : 'translate-x-0'
            }`}
          />
        </button>
      ) : (
        <div className="flex items-center gap-2 shrink-0">
          {trailingBadge}
          {valueLabel && (
            <span className="text-[12px] text-zinc-500 dark:text-zinc-400 font-medium">
              {valueLabel}
            </span>
          )}
          {!hideChevron && <Icons.Chevron />}
        </div>
      )}
    </div>
  );

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 w-full h-[100dvh] bg-[#F6F6F9] dark:bg-[#000000] text-[#09090B] dark:text-white overflow-y-auto scroll-container transition-colors duration-200 bisho-push-enter"
    >
      <div className="max-w-xl mx-auto w-full">
        {/* 1. Minimal Frosted Sticky Header */}
        <header className="sticky top-0 z-20 h-14 px-4 backdrop-blur-xl bg-white/90 dark:bg-[#000000]/85 border-b border-zinc-200/80 dark:border-white/[0.06] flex items-center justify-between transition-colors">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="رجوع"
            className="w-9 h-9 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] text-[#09090B] dark:text-white flex items-center justify-center active:scale-90 transition-all cursor-pointer hover:bg-zinc-200/70 dark:hover:bg-white/[0.1]"
          >
            <Icons.Back />
          </button>

          <h1 className="text-[16px] font-bold text-[#09090B] dark:text-white tracking-tight">
            الإعدادات
          </h1>

          <div className="w-9" aria-hidden="true" />
        </header>

        {/* 2. Flagship Account Identity Card (Opens Edit Profile) */}
        <div className="mx-4 mt-4">
          <button
            type="button"
            onClick={() => navigate('/edit-profile')}
            className="w-full p-4 rounded-[24px] bg-white border border-zinc-200/90 shadow-xs dark:shadow-none dark:bg-gradient-to-l dark:from-[#7C3AED]/14 dark:via-[#0C0C12] dark:to-[#0C0C12] dark:border-white/[0.08] flex items-center gap-3.5 text-right active:scale-[0.985] transition-all cursor-pointer"
          >
            {/* Right: Circular User Avatar */}
            <img
              src={avatarSrc}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={(e) => {
                if (e.currentTarget.src !== DEFAULT_USER_AVATAR_SVG) {
                  e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                }
              }}
              className="w-14 h-14 rounded-full object-cover ring-2 ring-fuchsia-500/35 shrink-0"
            />

            {/* Center: Display Name + @username + LevelBadge + Caption */}
            <div className="min-w-0 flex-1 flex flex-col items-start">
              <div className="w-full flex items-center gap-2 min-w-0">
                <span className="text-[16px] font-bold text-[#09090B] dark:text-white truncate leading-snug">
                  {displayName}
                </span>
                <LevelBadge
                  user={{
                    ...currentUser,
                    email: authSession?.user?.email || evaSession?.user?.email || currentUser?.email,
                  }}
                  level={currentUser?.level}
                  points={currentUser?.points}
                  xp={currentUser?.xp}
                  size="sm"
                />
              </div>

              {cleanHandle && (
                <span
                  dir="ltr"
                  className="text-[12.5px] text-zinc-500 dark:text-zinc-400 truncate max-w-full leading-snug mt-0.5"
                >
                  @{cleanHandle}
                </span>
              )}

              <span className="text-[11.5px] font-medium text-[#9333EA] dark:text-[#E879F9]/90 mt-1 leading-snug">
                تعديل الملف الشخصي والنبذة
              </span>
            </div>

            {/* Left: Subtle Edit/Chevron Pill */}
            <div className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-white/[0.06] flex items-center justify-center text-zinc-500 dark:text-zinc-400 shrink-0">
              <Icons.EditPencil />
            </div>
          </button>
        </div>

        {/* 3. Refined Grouped Sections */}
        <main className="mx-4 mt-5 space-y-5 pb-28">
          {/* Group 1: الحساب والخصوصية */}
          <div>
            <h2 className="px-2 mb-2 text-[12.5px] font-semibold text-zinc-500">
              الحساب والخصوصية
            </h2>
            <section className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs dark:shadow-none divide-y divide-zinc-200/70 dark:divide-white/[0.05] overflow-hidden transition-colors">
              <SettingRow
                icon={<Icons.ShieldLock />}
                iconTone="emerald"
                title="الأمان"
                subtitle="البريد، كلمة المرور، وحماية ملكية الحساب"
                trailingBadge={
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>موثّق</span>
                  </span>
                }
                onClick={() => navigate('/settings/security')}
              />
              <SettingRow
                icon={<Icons.Lock />}
                title="حساب خاص"
                subtitle={
                  currentUser?.is_private
                    ? 'فقط المتابعون المقبولون يرون منشوراتك ومقاطع Bishot وقصصك'
                    : 'إخفاء المنشورات ومقاطع Bishot والقصص عن غير المتابعين'
                }
                isToggle
                disabled={isTogglingPrivacy}
                toggleState={Boolean(currentUser?.is_private)}
                onToggle={async () => {
                  if (isTogglingPrivacy) return;
                  setIsTogglingPrivacy(true);
                  try {
                    await updatePrivateAccountPreference(!Boolean(currentUser?.is_private));
                  } finally {
                    setIsTogglingPrivacy(false);
                  }
                }}
              />
              <SettingRow
                icon={<Icons.Activity />}
                title="حالة النشاط"
                subtitle={
                  currentUser?.show_online_status !== false
                    ? 'عرض متصل الآن وموعد آخر ظهور'
                    : 'إخفاء حالة النشاط تماماً'
                }
                isToggle
                toggleState={currentUser?.show_online_status !== false}
                onToggle={() => {
                  const currentVal = currentUser?.show_online_status !== false;
                  void updateOnlineStatusPreference(!currentVal);
                }}
              />
            </section>
          </div>

          {/* Group 2: المظهر والتفضيلات */}
          <div>
            <h2 className="px-2 mb-2 text-[12.5px] font-semibold text-zinc-500">
              المظهر والتفضيلات
            </h2>
            <section className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs dark:shadow-none divide-y divide-zinc-200/70 dark:divide-white/[0.05] overflow-hidden transition-colors">
              {/* Modern Visual Theme Switcher Row */}
              <div className="px-4 py-3.5 flex items-center justify-between gap-3 select-none">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0 transition-colors ${ICON_BADGE_CLASSES.default}`}
                  >
                    {theme === 'dark' ? <Icons.Moon /> : <Icons.Sun />}
                  </div>
                  <div className="flex flex-col text-right min-w-0">
                    <span className="text-[14.5px] font-semibold text-[#09090B] dark:text-zinc-100 leading-snug">
                      المظهر
                    </span>
                    <span className="text-[12px] text-zinc-500 mt-0.5 leading-snug truncate">
                      {theme === 'dark' ? 'الوضع الداكن مفعّل' : 'الوضع المشرق مفعّل'}
                    </span>
                  </div>
                </div>

                {/* Compact Segmented Control (داكن / مشرق) */}
                <div
                  role="radiogroup"
                  aria-label="اختيار المظهر"
                  className="p-1 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] border border-zinc-200/80 dark:border-white/[0.07] flex items-center gap-1 shrink-0"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={theme === 'dark'}
                    onClick={() => handleSelectTheme('dark')}
                    className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold flex items-center gap-1 transition-all duration-200 cursor-pointer active:scale-95 ${
                      theme === 'dark'
                        ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-[0_2px_10px_rgba(192,38,211,0.38)]'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Icons.Moon className="w-3.5 h-3.5" />
                    <span>داكن</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={theme === 'light'}
                    onClick={() => handleSelectTheme('light')}
                    className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold flex items-center gap-1 transition-all duration-200 cursor-pointer active:scale-95 ${
                      theme === 'light'
                        ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-[0_2px_10px_rgba(192,38,211,0.35)]'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Icons.Sun className="w-3.5 h-3.5" />
                    <span>مشرق</span>
                  </button>
                </div>
              </div>

              <SettingRow
                icon={<Icons.Bell />}
                title="الإشعارات"
                subtitle="الرسائل، الإعجابات، والتعليقات"
                onClick={() => navigate('/settings/notifications')}
              />
              <SettingRow
                icon={<Icons.Globe />}
                title="اللغة"
                valueLabel="العربية"
                onClick={() => {}}
              />
            </section>
          </div>

          {/* Group 3: الدعم والجلسة */}
          <div>
            <h2 className="px-2 mb-2 text-[12.5px] font-semibold text-zinc-500">
              الدعم والجلسة
            </h2>
            <section className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs dark:shadow-none divide-y divide-zinc-200/70 dark:divide-white/[0.05] overflow-hidden transition-colors">
              <SettingRow
                icon={<Icons.Help />}
                title="المساعدة والدعم"
                subtitle="الأسئلة الشائعة والتواصل مع الدعم"
                onClick={() => {}}
              />
              <SettingRow
                icon={<Icons.FileText />}
                title="الشروط والاستخدام"
                subtitle="قوانين المجتمع، الخصوصية، وحقوق الاستخدام"
                onClick={() => navigate('/settings/terms')}
              />
              <SettingRow
                icon={<Icons.Info />}
                title="حول التطبيق"
                subtitle="تعرف على вιѕнσ، الإصدار، ومزايا المنصة"
                onClick={() => navigate('/settings/about')}
              />
              <SettingRow
                icon={<Icons.Logout />}
                iconTone="rose"
                title={isLoggingOut ? 'جاري تسجيل الخروج...' : 'تسجيل الخروج'}
                titleTone="rose"
                subtitle={isLoggingOut ? 'يرجى الانتظار لحظة' : 'إنهاء جلستك الحالية على هذا الجهاز'}
                onClick={handleLogout}
                disabled={isLoggingOut}
                hideChevron
              />
            </section>
          </div>

          {/* Founder / Admin Exclusive Tools (STRICTLY hidden for regular users) */}
          {isFounderOrAdmin && (
            <div>
              <h2 className="px-2 mb-2 text-[12.5px] font-semibold text-zinc-500">
                أدوات المؤسس والإشراف
              </h2>
              <section className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-fuchsia-500/25 dark:border-fuchsia-500/20 shadow-xs dark:shadow-none divide-y divide-zinc-200/70 dark:divide-white/[0.05] overflow-hidden transition-colors">
                <button
                  type="button"
                  onClick={triggerWelcomeIntroPreview}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 active:bg-zinc-100/80 dark:active:bg-white/[0.04] transition-colors cursor-pointer select-none text-right"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-9 h-9 rounded-[12px] bg-gradient-to-tr from-[#6D28D9] via-[#A855F7] to-[#E879F9] text-white shadow-[0_2px_12px_rgba(168,85,247,0.4)] flex items-center justify-center shrink-0">
                      <Icons.CinematicSpark />
                    </div>
                    <div className="flex flex-col text-right min-w-0">
                      <span className="text-[14.5px] font-bold text-[#09090B] dark:text-zinc-100 leading-snug truncate">
                        معاينة شاشة الترحيب السينمائية
                      </span>
                      <span className="text-[12px] text-zinc-500 mt-0.5 leading-snug line-clamp-1">
                        عرض الكوكب والعبارات الخمس وظهور شعار BISHO فوراً
                      </span>
                    </div>
                  </div>
                  <Icons.Chevron />
                </button>

                {isDevAccount && (
                  <button
                    type="button"
                    onClick={openDevLab}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 active:bg-zinc-100/80 dark:active:bg-white/[0.04] transition-colors cursor-pointer select-none text-right"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-9 h-9 rounded-[12px] bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-[0_2px_10px_rgba(192,38,211,0.35)] flex items-center justify-center shrink-0">
                        <Icons.TerminalFlask />
                      </div>
                      <div className="flex flex-col text-right min-w-0">
                        <span className="text-[14.5px] font-bold text-[#09090B] dark:text-zinc-100 leading-snug truncate">
                          مختبر المطور (QA)
                        </span>
                        <span className="text-[12px] text-zinc-500 mt-0.5 leading-snug line-clamp-1">
                          فحص الأنظمة، السينما، النقاط، والذكاء الاصطناعي
                        </span>
                      </div>
                    </div>
                    <Icons.Chevron />
                  </button>
                )}
              </section>
            </div>
          )}

          {/* 4. Minimal Signature Footer */}
          <footer className="mt-6 mb-4 text-center select-none">
            <span
              dir="ltr"
              className="inline-flex items-baseline gap-1 text-[11.5px] text-zinc-500 dark:text-zinc-600 tracking-wide font-medium"
            >
              <span className="font-semibold tracking-[0.12em]">
                вιѕн
                <span className="bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] bg-clip-text text-transparent">
                  σ
                </span>
              </span>
              <span>· v1.0</span>
            </span>
          </footer>
        </main>
      </div>

      {currentUser && (
        <EditProfileModal
          isOpen={isEditProfileOpen}
          onClose={() => setIsEditProfileOpen(false)}
          currentUser={currentUser}
        />
      )}

      {isSecurityOpen && (
        <SecurityScreen onBack={() => setIsSecurityOpen(false)} />
      )}

      {isTermsOpen && (
        <TermsAndGuidelinesScreen onBack={() => setIsTermsOpen(false)} />
      )}

      {isAboutOpen && (
        <AboutAppScreen onBack={() => setIsAboutOpen(false)} />
      )}
    </div>
  );
};

export const Settings = SettingsScreen;
export default SettingsScreen;
