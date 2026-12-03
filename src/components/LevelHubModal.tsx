import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  X,
  Check,
  Lock,
  Sparkles,
  ImagePlus,
  CirclePlus,
  MessageCircle,
  Heart,
  Flame,
  Crown,
  Trophy,
  CalendarCheck,
  Loader2,
} from 'lucide-react';
import { getLevelInfo } from '../lib/feedAlgorithm';
import {
  LEVEL_TIERS_LIST,
  MAX_LEVEL,
  getRankTitle,
} from '../lib/levelConfig';
import { useEva } from '../context/EvaContext';
import { getSupabaseClient, isValidUuid, saveStoredSessionUser } from '../lib/supabase';
import { safeResilientUpdate, shouldSkipNetworkRequest } from '../lib/supabaseResilience';
import { AnimatedModal } from './MotionPrimitives';
import { LevelBadge } from './LevelBadge';
import { BishotIcon } from './BishotIcon';

export { getRankTitle };

const DAILY_CHECKIN_POINTS = 30;
const CHECKIN_COOLDOWN_MS = 24 * 60 * 60 * 1000;

const SPARKLE_PARTICLES = [
  { tx: '-46px', ty: '-30px', color: 'bg-[#F59E0B]', delay: '0ms' },
  { tx: '48px', ty: '-28px', color: 'bg-[#F472B6]', delay: '20ms' },
  { tx: '-62px', ty: '4px', color: 'bg-[#7C3AED]', delay: '35ms' },
  { tx: '64px', ty: '6px', color: 'bg-[#C026D3]', delay: '15ms' },
  { tx: '-34px', ty: '32px', color: 'bg-[#E879F9]', delay: '40ms' },
  { tx: '36px', ty: '30px', color: 'bg-[#FBBF24]', delay: '25ms' },
  { tx: '-14px', ty: '-44px', color: 'bg-[#C026D3]', delay: '10ms' },
  { tx: '18px', ty: '-42px', color: 'bg-[#F59E0B]', delay: '30ms' },
];

function parseTimestampMs(raw?: string | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export interface LevelHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  points: number;
  displayName?: string;
  isOwnProfile?: boolean;
}

type TierRangeFilter = 'all' | '1-8' | '9-16' | '17-24';

const TIER_FILTER_OPTIONS: Array<{ id: TierRangeFilter; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: '1-8', label: '1–8' },
  { id: '9-16', label: '9–16' },
  { id: '17-24', label: '17–24' },
];

interface EarnMethod {
  id: string;
  title: string;
  subtitle: string;
  reward: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  iconColor: string;
  pillClass: string;
}

const EARN_METHODS: EarnMethod[] = [
  {
    id: 'post',
    title: 'نشر منشور جديد',
    subtitle: 'شارك صورك أو أفكارك مع المجتمع',
    reward: '+20 نقطة',
    icon: ImagePlus,
    iconBg: 'bg-violet-50 border-violet-200 dark:bg-violet-500/15 dark:border-violet-400/20',
    iconColor: 'text-violet-600 dark:text-violet-300',
    pillClass: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-200 dark:border-violet-400/25',
  },
  {
    id: 'reel',
    title: 'نشر Bishot جديد',
    subtitle: 'ارفع فيديو قصير في قسم Bishot',
    reward: '+30 نقطة',
    icon: BishotIcon,
    iconBg: 'bg-fuchsia-50 border-fuchsia-200 dark:bg-fuchsia-500/15 dark:border-fuchsia-400/20',
    iconColor: 'text-fuchsia-600 dark:text-fuchsia-300',
    pillClass: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-500/15 dark:text-fuchsia-200 dark:border-fuchsia-400/25',
  },
  {
    id: 'story',
    title: 'نشر قصة (ستوري)',
    subtitle: 'شارك لحظتك اليومية',
    reward: '+10 نقاط',
    icon: CirclePlus,
    iconBg: 'bg-pink-50 border-pink-200 dark:bg-pink-500/15 dark:border-pink-400/20',
    iconColor: 'text-pink-600 dark:text-pink-300',
    pillClass: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-500/15 dark:text-pink-200 dark:border-pink-400/25',
  },
  {
    id: 'comment',
    title: 'التفاعل والتعليق',
    subtitle: 'اترك تعليقاً على منشورات الآخرين',
    reward: '+5 نقاط',
    icon: MessageCircle,
    iconBg: 'bg-sky-50 border-sky-200 dark:bg-sky-500/15 dark:border-sky-400/20',
    iconColor: 'text-sky-600 dark:text-sky-300',
    pillClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:border-sky-400/25',
  },
  {
    id: 'likes',
    title: 'الحصول على إعجابات',
    subtitle: 'عندما يعجب الآخرون بمحتواك',
    reward: '+5 نقاط',
    icon: Heart,
    iconBg: 'bg-rose-50 border-rose-200 dark:bg-rose-500/15 dark:border-rose-400/20',
    iconColor: 'text-rose-600 dark:text-rose-300',
    pillClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-200 dark:border-rose-400/25',
  },
  {
    id: 'daily',
    title: 'تواجدك اليومي',
    subtitle: 'افتح التطبيق وتفاعل يومياً',
    reward: '+10 نقاط',
    icon: Flame,
    iconBg: 'bg-amber-50 border-amber-200 dark:bg-amber-500/15 dark:border-amber-400/20',
    iconColor: 'text-amber-600 dark:text-amber-300',
    pillClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-400/25',
  },
];

export const LevelHubModal: React.FC<LevelHubModalProps> = ({
  isOpen,
  onClose,
  points,
  displayName,
  isOwnProfile = true,
}) => {
  const {
    currentUser,
    setCurrentUser,
    setUsers,
    setProfilesMap,
    profileCacheRef,
    supabaseConfig,
  } = useEva();

  const userId = currentUser?.id ? String(currentUser.id) : '';
  const storageKey = userId ? `bisho_last_checkin_${userId}` : '';

  const [optimisticPoints, setOptimisticPoints] = useState<number | null>(null);
  const [lastCheckinIso, setLastCheckinIso] = useState<string | null>(null);
  const [checkedAtMs, setCheckedAtMs] = useState<number>(() => Date.now());
  const [isClaiming, setIsClaiming] = useState<boolean>(false);
  const [claimBurstKey, setClaimBurstKey] = useState<number>(0);
  const claimAnimTimerRef = useRef<number | null>(null);

  const basePropPoints = Math.max(0, Number.isFinite(Number(points)) ? Math.floor(Number(points)) : 0);
  const safePoints = optimisticPoints !== null ? Math.max(basePropPoints, optimisticPoints) : basePropPoints;
  const levelInfo = getLevelInfo(safePoints);
  const rankTitle = getRankTitle(levelInfo.level);

  const [animatedProgress, setAnimatedProgress] = useState(0);
  const [tierFilter, setTierFilter] = useState<TierRangeFilter>('all');
  const activeTierRef = useRef<HTMLDivElement | null>(null);

  // Reset optimistic floor & transient burst animation when modal closes
  useEffect(() => {
    if (!isOpen) {
      setOptimisticPoints(null);
      setClaimBurstKey(0);
      if (claimAnimTimerRef.current) {
        window.clearTimeout(claimAnimTimerRef.current);
        claimAnimTimerRef.current = null;
      }
    }
  }, [isOpen]);

  // Load last_daily_checkin from localStorage + Supabase (profiles & eva_users) on modal open
  useEffect(() => {
    if (!isOpen || !isOwnProfile || !userId) return;

    let isMounted = true;
    setCheckedAtMs(Date.now());

    // 1. Immediate localStorage read for zero-flicker initial state
    let localIso: string | null = null;
    try {
      const saved = storageKey ? localStorage.getItem(storageKey) : null;
      if (parseTimestampMs(saved) !== null) {
        localIso = saved;
      }
    } catch {}

    // Also check in-memory currentUser field if present
    const memIsoRaw = (currentUser as any)?.last_daily_checkin;
    const memIso = parseTimestampMs(memIsoRaw) !== null ? String(memIsoRaw) : null;

    const pickLatestIso = (...candidates: Array<string | null | undefined>): string | null => {
      let bestIso: string | null = null;
      let bestMs = -1;
      for (const c of candidates) {
        const ms = parseTimestampMs(c);
        if (ms !== null && ms > bestMs) {
          bestMs = ms;
          bestIso = c as string;
        }
      }
      return bestIso;
    };

    const initialBest = pickLatestIso(localIso, memIso);
    if (initialBest) {
      setLastCheckinIso(initialBest);
    }

    // 2. Real-time check from Supabase `profiles` (with safe fallback to `eva_users`)
    const fetchCheckinTimestamp = async () => {
      const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!client) return;

      const [profRes, evaRes] = await Promise.allSettled([
        client.from('profiles').select('last_daily_checkin').eq('id', userId).maybeSingle(),
        client.from('eva_users').select('last_daily_checkin').eq('id', userId).maybeSingle(),
      ]);

      if (!isMounted) return;

      const profIso =
        profRes.status === 'fulfilled' && !profRes.value.error
          ? (profRes.value.data as any)?.last_daily_checkin
          : null;
      const evaIso =
        evaRes.status === 'fulfilled' && !evaRes.value.error
          ? (evaRes.value.data as any)?.last_daily_checkin
          : null;

      const latest = pickLatestIso(localIso, memIso, profIso, evaIso);
      if (latest) {
        setLastCheckinIso(latest);
        try {
          if (storageKey) localStorage.setItem(storageKey, latest);
        } catch {}
      }
    };

    void fetchCheckinTimestamp();

    return () => {
      isMounted = false;
    };
  }, [isOpen, isOwnProfile, userId, storageKey, supabaseConfig, (currentUser as any)?.last_daily_checkin]);

  const lastCheckinMs = parseTimestampMs(lastCheckinIso);
  const isOnCooldown =
    lastCheckinMs !== null && checkedAtMs - lastCheckinMs < CHECKIN_COOLDOWN_MS;
  const isClaimable = !isOnCooldown;

  // Clean up transient claim animation timeout on unmount
  useEffect(() => {
    return () => {
      if (claimAnimTimerRef.current) {
        window.clearTimeout(claimAnimTimerRef.current);
      }
    };
  }, []);

  const handleDailyCheckIn = useCallback(async () => {
    if (isClaiming || !isClaimable || !userId) return;

    setIsClaiming(true);
    const nowIso = new Date().toISOString();
    const newPoints = safePoints + DAILY_CHECKIN_POINTS;
    const newLevel = getLevelInfo(newPoints).level;

    try {
      const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();

      if (client && !shouldSkipNetworkRequest('profile_sync')) {
        await Promise.allSettled([
          isValidUuid(userId)
            ? safeResilientUpdate(
                client,
                'profiles',
                { points: newPoints, last_daily_checkin: nowIso },
                'id',
                userId
              )
            : Promise.resolve(),
          safeResilientUpdate(
            client,
            'eva_users',
            { xp: newPoints, level: newLevel, last_daily_checkin: nowIso },
            'id',
            userId
          ),
        ]);
      }

      // 3. Persist locally as anti-cheat fallback
      try {
        if (storageKey) localStorage.setItem(storageKey, nowIso);
      } catch {}

      setLastCheckinIso(nowIso);
      setCheckedAtMs(Date.now());
      setOptimisticPoints(newPoints);

      // 4. Immediately update global React user/profile state so Hero Ring, Profile & Reels LevelBadge refresh live
      setCurrentUser((prev) => {
        if (!prev || String(prev.id) !== userId) return prev;
        const updatedSelf = {
          ...prev,
          xp: newPoints,
          points: newPoints,
          level: newLevel,
          last_daily_checkin: nowIso,
        } as any;
        saveStoredSessionUser(updatedSelf);
        return updatedSelf;
      });

      setUsers((prev) =>
        prev.map((u) =>
          String(u.id) === userId
            ? ({ ...u, xp: newPoints, points: newPoints, level: newLevel } as any)
            : u
        )
      );

      setProfilesMap((prev) => {
        if (!prev[userId]) return prev;
        return {
          ...prev,
          [userId]: {
            ...prev[userId],
            xp: newPoints,
            points: newPoints,
            level: newLevel,
          } as any,
        };
      });

      if (profileCacheRef?.current?.[userId]?.user) {
        profileCacheRef.current[userId] = {
          ...profileCacheRef.current[userId],
          user: {
            ...profileCacheRef.current[userId].user!,
            xp: newPoints,
            level: newLevel,
          },
        };
      }

      // 5. Trigger signature вιѕнσ 60fps claim animation (+30 float, cosmic particles & ring pulse)
      setClaimBurstKey((prev) => prev + 1);
      if (claimAnimTimerRef.current) {
        window.clearTimeout(claimAnimTimerRef.current);
      }
      claimAnimTimerRef.current = window.setTimeout(() => {
        setClaimBurstKey(0);
      }, 1050);
    } finally {
      setIsClaiming(false);
    }
  }, [
    isClaiming,
    isClaimable,
    userId,
    safePoints,
    supabaseConfig,
    storageKey,
    setCurrentUser,
    setUsers,
    setProfilesMap,
    profileCacheRef,
  ]);

  useEffect(() => {
    if (!isOpen || !isOwnProfile) {
      setAnimatedProgress(0);
      return;
    }

    const rafId = window.requestAnimationFrame(() => {
      setAnimatedProgress(levelInfo.progressPercentage);
    });

    const scrollTimer = window.setTimeout(() => {
      activeTierRef.current?.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }, 140);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(scrollTimer);
    };
  }, [isOpen, isOwnProfile, levelInfo.progressPercentage]);

  const activeConfig = levelInfo.config;
  const nextConfig = levelInfo.nextConfig;
  const isMaxLevel = levelInfo.isMaxLevel || levelInfo.level >= MAX_LEVEL;

  const ringSize = 152;
  const strokeWidth = 9;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clampedPct = Math.min(100, Math.max(0, animatedProgress));
  const strokeDashoffset = circumference - (clampedPct / 100) * circumference;

  const glowRadialStyle = activeConfig.radialGlow;
  const gradientStart = activeConfig.color;
  const gradientMid = activeConfig.secondaryColor;
  const gradientEnd = isMaxLevel ? '#F59E0B' : nextConfig.color;

  const filteredTiers = LEVEL_TIERS_LIST.filter((tier) => {
    if (tierFilter === '1-8') return tier.level >= 1 && tier.level <= 8;
    if (tierFilter === '9-16') return tier.level >= 9 && tier.level <= 16;
    if (tierFilter === '17-24') return tier.level >= 17 && tier.level <= 24;
    return true;
  });

  return (
    <AnimatedModal
      isOpen={Boolean(isOpen && isOwnProfile)}
      onClose={onClose}
      variant="fullscreen"
      zIndexClass="z-[130]"
      ariaLabel="المستوى والنقاط"
      panelClassName="bg-[#F6F6F9] dark:bg-[#000000] text-[#09090B] dark:text-white flex flex-col"
    >
      {/* Sticky Minimal Top Header */}
      <header className="shrink-0 sticky top-0 z-20 bg-white/90 dark:bg-[#000000]/90 backdrop-blur-md border-b border-zinc-200/80 dark:border-white/[0.07]">
        <div className="max-w-lg mx-auto w-full px-4 h-16 flex items-center justify-between">
          <div className="w-11 h-11 flex items-center justify-center">
            <div className="w-9 h-9 rounded-full bg-amber-50 dark:bg-white/[0.04] border border-amber-200/80 dark:border-white/[0.07] flex items-center justify-center">
              <Trophy className="w-4 h-4 text-amber-500 dark:text-amber-400" />
            </div>
          </div>

          <div className="flex flex-col items-center text-center">
            <h2 className="text-[16px] font-bold text-[#09090B] dark:text-white tracking-tight">المستوى والنقاط</h2>
            {!isOwnProfile && displayName && (
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium truncate max-w-[180px]">
                {displayName}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-[#F4F4F8] hover:bg-zinc-200/80 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] border border-zinc-200/80 dark:border-white/[0.07] flex items-center justify-center text-zinc-600 hover:text-[#09090B] dark:text-zinc-300 dark:hover:text-white active:scale-95 transition-transform cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Scrollable Content Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="max-w-lg mx-auto w-full px-4 pt-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] space-y-6">
          {/* SECTION 1: Hero Level & Progress Card */}
          <section className="relative rounded-[28px] bg-white dark:bg-[#0e0e13] border border-zinc-200/80 dark:border-white/[0.07] shadow-sm dark:shadow-none p-5 overflow-hidden">
            {/* Subtle Ambient Radial Glow */}
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none"
              style={{ background: glowRadialStyle }}
            />

            <div className="relative z-10 flex flex-col items-center">
              {/* Glowing Circular Level Progress Ring */}
              <div className="relative flex items-center justify-center" style={{ width: ringSize, height: ringSize }}>
                {/* Radiant Shockwave Halo on Daily Check-In Claim */}
                {claimBurstKey > 0 && (
                  <span
                    key={`ring-pulse-${claimBurstKey}`}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#E879F9]/75 animate-bisho-ring-shockwave"
                    style={{
                      boxShadow: '0 0 26px rgba(232, 121, 249, 0.5)',
                    }}
                  />
                )}
                <svg
                  width={ringSize}
                  height={ringSize}
                  viewBox={`0 0 ${ringSize} ${ringSize}`}
                  className="-rotate-90 overflow-visible"
                >
                  <defs>
                    <linearGradient id="bishoLevelRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor={gradientStart} />
                      <stop offset="52%" stopColor={gradientMid} />
                      <stop offset="100%" stopColor={gradientEnd} />
                    </linearGradient>
                  </defs>

                  {/* Track Ring */}
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={radius}
                    fill="none"
                    className="stroke-zinc-200 dark:stroke-white/[0.06]"
                    strokeWidth={strokeWidth}
                  />

                  {/* Active Progress Arc */}
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={radius}
                    fill="none"
                    stroke="url(#bishoLevelRingGrad)"
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    style={{
                      transition: 'stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                      filter: activeConfig.ringGlowFilter,
                    }}
                  />
                </svg>

                {/* Center Level Readout */}
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] font-semibold tracking-wider text-zinc-500 dark:text-zinc-400">
                    المستوى الحالي
                  </span>
                  <div
                    dir="ltr"
                    className="mt-0.5 text-[32px] leading-none font-black tracking-tight tabular-nums text-[#09090B] dark:text-white"
                    style={
                      isMaxLevel
                        ? {
                            textShadow: '0 0 18px rgba(245, 158, 11, 0.45)',
                          }
                        : undefined
                    }
                  >
                    LV {levelInfo.level}
                  </div>
                  <span
                    className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums border"
                    style={{
                      background: activeConfig.badgeBg,
                      color: activeConfig.textColor,
                      borderColor: activeConfig.borderColor,
                      boxShadow: activeConfig.glowShadow,
                    }}
                  >
                    {isMaxLevel ? (
                      <>
                        <Crown className="w-3 h-3 shrink-0" />
                        <span>مكتمل 100%</span>
                      </>
                    ) : (
                      <span>{levelInfo.progressPercentage}%</span>
                    )}
                  </span>
                </div>
              </div>

              {/* Inline Daily Check-In Pill (Directly ABOVE Rank Title) */}
              <div className="mt-3 mb-2 flex flex-col items-center justify-center relative">
                {/* Signature вιѕнσ Claim Burst: Floating +30 Energy & 8 Cosmic Sparkle Dots */}
                {claimBurstKey > 0 && (
                  <div
                    key={`burst-${claimBurstKey}`}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible z-30"
                  >
                    <span
                      dir="ltr"
                      className="absolute left-1/2 top-0 whitespace-nowrap animate-bisho-checkin-float bg-gradient-to-r from-[#F59E0B] via-[#F472B6] to-[#C026D3] bg-clip-text text-transparent font-extrabold text-[18px] drop-shadow-[0_0_12px_rgba(232,121,249,0.8)]"
                    >
                      +30 نقطة ✨
                    </span>
                    {SPARKLE_PARTICLES.map((particle, idx) => (
                      <span
                        key={idx}
                        className={`absolute w-1.5 h-1.5 rounded-full animate-bisho-sparkle-dot ${particle.color}`}
                        style={
                          {
                            '--tx': particle.tx,
                            '--ty': particle.ty,
                            animationDelay: particle.delay,
                          } as React.CSSProperties
                        }
                      />
                    ))}
                  </div>
                )}

                {isClaimable ? (
                  <button
                    type="button"
                    disabled={isClaiming}
                    onClick={handleDailyCheckIn}
                    className="h-9 px-4 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[13px] font-bold shadow-[0_0_20px_rgba(192,38,211,0.45)] border border-white/20 flex items-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-80 disabled:cursor-wait whitespace-nowrap"
                  >
                    {isClaiming ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <CalendarCheck className="w-4 h-4 shrink-0" />
                    )}
                    <span>تسجيل يومي</span>
                    <span
                      dir="ltr"
                      className="px-2 py-0.5 rounded-full bg-black/25 text-amber-300 text-[11px] font-bold tabular-nums"
                    >
                      +30
                    </span>
                  </button>
                ) : (
                  <div
                    className="h-8 px-3.5 rounded-full flex items-center gap-1.5 text-[12px] font-medium cursor-default transition-all duration-300 bg-purple-50 border border-purple-200/80 text-purple-700 dark:bg-white/[0.05] dark:border-fuchsia-400/20 dark:text-zinc-300 animate-in fade-in zoom-in-95 duration-300 whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5] text-[#C026D3] dark:text-[#E879F9] shrink-0" />
                    <span>تم تسجيل حضورك اليوم · نراك غداً ✨</span>
                  </div>
                )}
              </div>

              {/* Dynamic Rank Title */}
              <div className="text-center">
                <div
                  className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border"
                  style={{
                    background: activeConfig.tintBg,
                    borderColor: activeConfig.borderColor,
                  }}
                >
                  {isMaxLevel ? (
                    <Crown className="w-3.5 h-3.5 shrink-0" style={{ color: activeConfig.textOnLight }} />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: activeConfig.color }} />
                  )}
                  <span className="text-[14px] font-bold text-[#09090B] dark:text-white">{rankTitle}</span>
                </div>
              </div>

              {/* 3 Compact Metric Pills */}
              <div className="w-full grid grid-cols-3 gap-2 mt-5">
                <div className="rounded-2xl bg-[#F6F6F9] dark:bg-[#000000]/65 border border-zinc-200/80 dark:border-white/[0.07] px-2.5 py-3 flex flex-col items-center text-center">
                  <span className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400">نقاطك الحالية</span>
                  <span className="mt-1 text-[14px] font-bold text-[#09090B] dark:text-amber-300 tabular-nums">
                    {safePoints.toLocaleString('en-US')} نقطة
                  </span>
                </div>

                <div className="rounded-2xl bg-[#F6F6F9] dark:bg-[#000000]/65 border border-zinc-200/80 dark:border-white/[0.07] px-2.5 py-3 flex flex-col items-center text-center">
                  <span className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400">المستوى القادم</span>
                  {isMaxLevel ? (
                    <span className="mt-1 text-[12px] font-extrabold text-amber-700 dark:text-[#FEF08A] tabular-nums">
                      الحد الأقصى — LV 24
                    </span>
                  ) : (
                    <span
                      dir="ltr"
                      className="mt-1 px-2 py-0.5 rounded-full text-[12px] font-extrabold tabular-nums border"
                      style={{
                        background: nextConfig.badgeBg,
                        color: nextConfig.textColor,
                        borderColor: nextConfig.borderColor,
                      }}
                    >
                      LV {levelInfo.level + 1}
                    </span>
                  )}
                </div>

                <div className="rounded-2xl bg-[#F6F6F9] dark:bg-[#000000]/65 border border-zinc-200/80 dark:border-white/[0.07] px-2.5 py-3 flex flex-col items-center text-center">
                  <span className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400">المتبقي للترقية</span>
                  <span className="mt-1 text-[13.5px] font-bold text-[#09090B] dark:text-zinc-100 tabular-nums">
                    {isMaxLevel ? 'مكتمل 100% ✦' : `${levelInfo.pointsToNext.toLocaleString('en-US')} نقطة`}
                  </span>
                </div>
              </div>

              {/* Crisp Horizontal Progress Bar */}
              <div className="w-full mt-4 pt-4 border-t border-zinc-200/80 dark:border-white/[0.06]">
                <div className="flex items-center justify-between gap-2 text-[12px] mb-2">
                  <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                    {isMaxLevel
                      ? 'الحد الأقصى للمستويات — LV 24'
                      : `التقدم للمستوى ${levelInfo.level + 1} — متبقي ${levelInfo.pointsToNext.toLocaleString('en-US')} نقطة`}
                  </span>
                  <span className="text-[12px] font-bold text-zinc-700 dark:text-zinc-300 tabular-nums shrink-0">
                    {isMaxLevel ? 'مكتمل 100%' : `${levelInfo.progressPercentage}%`}
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-zinc-200 dark:bg-black/80 border border-zinc-200 dark:border-white/[0.07] overflow-hidden p-[2px]">
                  <div
                    className="h-full rounded-full transition-all duration-700 ease-out"
                    style={{
                      width: `${Math.max(clampedPct > 0 ? 6 : 0, clampedPct)}%`,
                      background: `linear-gradient(90deg, ${activeConfig.color}, ${isMaxLevel ? '#F59E0B' : nextConfig.color})`,
                      boxShadow: activeConfig.glowShadow,
                    }}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 2: Level Roadmap / Tiers */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <h3 className="text-[15px] font-bold text-[#09090B] dark:text-white">مسار المستويات</h3>
              <span dir="ltr" className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
                LV 1 — LV {MAX_LEVEL}
              </span>
            </div>

            {/* Quick Tier Filter Controls */}
            <div className="flex items-center gap-1.5 px-1 overflow-x-auto no-scrollbar">
              {TIER_FILTER_OPTIONS.map((option) => {
                const isSelected = tierFilter === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setTierFilter(option.id)}
                    className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-[12px] font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 tabular-nums border ${
                      isSelected
                        ? 'bg-[#09090B] text-white border-[#09090B] dark:bg-white dark:text-[#09090B] dark:border-white shadow-sm'
                        : 'bg-white dark:bg-[#0e0e13] text-zinc-600 dark:text-zinc-300 border-zinc-200/80 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-2 -mx-4 px-4 snap-x snap-mandatory">
              {filteredTiers.map((tier) => {
                const isCompleted = tier.level < levelInfo.level;
                const isCurrent = tier.level === levelInfo.level;
                const isLocked = !isCompleted && !isCurrent;
                const isTierMax = tier.level === MAX_LEVEL;

                return (
                  <div
                    key={tier.level}
                    ref={isCurrent ? activeTierRef : undefined}
                    className="snap-center shrink-0 w-[142px] rounded-[22px] p-3.5 flex flex-col justify-between transition-transform border relative overflow-hidden bg-white dark:bg-[#0e0e13]"
                    style={{
                      borderColor: isCurrent
                        ? tier.color
                        : isCompleted
                        ? tier.borderColor
                        : undefined,
                      backgroundImage: isCurrent
                        ? `linear-gradient(160deg, ${tier.tintBg} 0%, transparent 72%)`
                        : isCompleted
                        ? `linear-gradient(160deg, ${tier.tintBg} 0%, transparent 55%)`
                        : undefined,
                      boxShadow: isCurrent ? tier.glowShadow : undefined,
                    }}
                  >
                    {/* Subtle Color Accent Corner Strip */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0 left-0 right-0 h-[3px]"
                      style={{
                        background: tier.badgeBg,
                        opacity: isLocked ? 0.45 : 1,
                      }}
                    />

                    {/* Top Status Row */}
                    <div className="flex items-center justify-between gap-1.5 pt-0.5">
                      {isCurrent ? (
                        <LevelBadge level={tier.level} size="md" />
                      ) : (
                        <span
                          dir="ltr"
                          className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border tabular-nums"
                          style={
                            isLocked
                              ? {
                                  background: tier.tintBg,
                                  borderColor: tier.borderColor,
                                  color: undefined,
                                }
                              : {
                                  background: tier.badgeBg,
                                  borderColor: tier.borderColor,
                                  color: tier.textColor,
                                }
                          }
                        >
                          {isTierMax && <Crown className="w-2.5 h-2.5 shrink-0" />}
                          <span className={isLocked ? 'text-[#09090B] dark:text-zinc-100' : ''}>
                            LV {tier.level}
                          </span>
                        </span>
                      )}

                      {isCompleted ? (
                        <span className="w-6 h-6 rounded-full bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/15 dark:border-emerald-400/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        </span>
                      ) : isCurrent ? (
                        isTierMax ? (
                          <span
                            className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                            style={{
                              background: tier.badgeBg,
                              color: tier.textColor,
                              boxShadow: tier.glowShadow,
                            }}
                          >
                            <Crown className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{
                              backgroundColor: tier.color,
                              boxShadow: tier.glowShadow,
                            }}
                          />
                        )
                      ) : (
                        <span className="w-6 h-6 rounded-full bg-[#F4F4F8] dark:bg-white/[0.04] flex items-center justify-center text-zinc-400 dark:text-zinc-500 shrink-0">
                          <Lock className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    {/* Rank Title */}
                    <div className="mt-3.5">
                      <p
                        className={`text-[13px] font-bold leading-snug ${
                          isLocked ? 'text-zinc-600 dark:text-zinc-300' : 'text-[#09090B] dark:text-white'
                        }`}
                      >
                        {tier.titleAr}
                      </p>
                      <p className="mt-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {tier.minXp === 0
                          ? 'البداية • 0 نقطة'
                          : `${tier.minXp.toLocaleString('en-US')} نقطة`}
                      </p>
                    </div>

                    {/* Bottom Status Pill */}
                    <div className="mt-3 pt-2 border-t border-zinc-200/70 dark:border-white/[0.05] flex items-center justify-between gap-1.5">
                      {isCurrent ? (
                        <span className="text-[10.5px] font-bold text-[#09090B] dark:text-white">
                          {isTierMax ? 'الحد الأقصى ✦' : 'مستواك الحالي'}
                        </span>
                      ) : isCompleted ? (
                        <span className="text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400">
                          تم الإنجاز ✓
                        </span>
                      ) : (
                        <span className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400">
                          {isTierMax ? 'الرتبة القصوى' : 'مغلق'}
                        </span>
                      )}
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: tier.color,
                          boxShadow: isLocked ? undefined : `0 0 8px ${tier.color}`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* SECTION 3: How to Earn Points Guide */}
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-[15px] font-bold text-[#09090B] dark:text-white">كيف تحصل على النقاط؟</h3>
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">ترقية فورية وتلقائية</span>
            </div>

            <div className="rounded-[24px] bg-white dark:bg-[#0e0e13] border border-zinc-200/80 dark:border-white/[0.07] divide-y divide-zinc-200/70 dark:divide-white/[0.05] shadow-sm dark:shadow-none overflow-hidden">
              {EARN_METHODS.map((item) => {
                const IconComponent = item.icon;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${item.iconBg}`}
                      >
                        <IconComponent className={`w-[18px] h-[18px] ${item.iconColor}`} />
                      </div>
                      <div className="flex flex-col min-w-0 text-right">
                        <span className="text-[13.5px] font-bold text-[#09090B] dark:text-white leading-tight">
                          {item.title}
                        </span>
                        <span className="text-[11.5px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                          {item.subtitle}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 px-2.5 py-1 rounded-full border text-[11.5px] font-bold tabular-nums ${item.pillClass}`}
                    >
                      {item.reward}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </AnimatedModal>
  );
};

export default LevelHubModal;
