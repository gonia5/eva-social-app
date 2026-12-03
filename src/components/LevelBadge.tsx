import React from 'react';
import { Crown } from 'lucide-react';
import { getLevelInfo } from '../lib/feedAlgorithm';
import {
  LEVEL_CONFIG,
  LevelConfigEntry,
  MAX_LEVEL,
  clampLevel,
  getLevelConfig,
} from '../lib/levelConfig';
import { FounderBadge, isFounderAccount } from './FounderBadge';

export interface ResolvedLevelInfo {
  level: number;
  isMaxLevel: boolean;
  progressPercentage: number;
  pointsToNext: number;
  config?: LevelConfigEntry;
}

/**
 * Single source of truth for computing a user's real level from points/xp/level.
 * Uses the exact same formula as ProfileScreen & LevelHubModal (`getLevelInfo`).
 * Strictly caps at level 24 and rejects bogus values like 99; defaults to real LV 1.
 */
export function resolveUserLevelInfo(input: {
  points?: number | string | null;
  xp?: number | string | null;
  level?: number | string | null;
}): ResolvedLevelInfo {
  const { points, xp, level } = input;

  if (points !== undefined && points !== null && points !== '') {
    const numPoints = Number(points);
    if (Number.isFinite(numPoints)) {
      return getLevelInfo(Math.max(0, numPoints));
    }
  }

  if (xp !== undefined && xp !== null && xp !== '') {
    const numXp = Number(xp);
    if (Number.isFinite(numXp)) {
      return getLevelInfo(Math.max(0, numXp));
    }
  }

  if (level !== undefined && level !== null && level !== '') {
    const numLevel = Math.floor(Number(level));
    if (Number.isFinite(numLevel) && numLevel >= 1 && numLevel <= MAX_LEVEL) {
      const safeLvl = clampLevel(numLevel);
      const isMaxLevel = safeLvl >= MAX_LEVEL;
      const cfg = LEVEL_CONFIG[safeLvl];
      return {
        level: safeLvl,
        isMaxLevel,
        progressPercentage: isMaxLevel ? 100 : 0,
        pointsToNext: isMaxLevel ? 0 : Math.max(0, cfg.nextLevelXp - cfg.minXp),
        config: cfg,
      };
    }
  }

  return getLevelInfo(0);
}

const BASE_LEVEL_PILL_CLASS =
  'inline-flex items-center justify-center gap-1 rounded-full border font-extrabold tracking-wide leading-none select-none shrink-0 tabular-nums';

export function getLevelBadgeStyle(level: number): {
  pillClass: string;
  style: React.CSSProperties;
  config: LevelConfigEntry;
  isMaxLevel: boolean;
} {
  const safeLevel = clampLevel(level);
  const config = getLevelConfig(safeLevel);
  return {
    isMaxLevel: safeLevel >= MAX_LEVEL,
    config,
    pillClass: BASE_LEVEL_PILL_CLASS,
    style: {
      background: config.badgeBg,
      color: config.textColor,
      borderColor: config.borderColor,
      boxShadow: config.glowShadow,
    },
  };
}

export interface LevelBadgeProps {
  user?: any;
  level?: number | string | null;
  points?: number | string | null;
  xp?: number | string | null;
  size?: 'sm' | 'md' | 'xs';
  variant?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  ariaLabel?: string;
  className?: string;
}

export const LevelBadge: React.FC<LevelBadgeProps> = ({
  user,
  level,
  points,
  xp,
  size = 'sm',
  variant: _variant,
  onClick,
  ariaLabel,
  className = '',
}) => {
  if (user && isFounderAccount(user)) {
    return <FounderBadge size={size === 'md' ? 'md' : 'sm'} className={className} />;
  }

  const levelInfo = resolveUserLevelInfo({ points, xp, level });
  const badgeStyle = getLevelBadgeStyle(levelInfo.level);

  const sizeClass =
    size === 'md'
      ? 'px-3 py-1 text-[11.5px]'
      : size === 'xs'
      ? 'px-1.5 py-[2px] text-[9.5px]'
      : 'px-2 py-[3px] text-[10px]';

  const baseClass = `${badgeStyle.pillClass} ${sizeClass} ${className}`.trim();
  const labelText = `LV ${levelInfo.level}`;
  const isMax = levelInfo.level >= MAX_LEVEL;

  const badgeInner = (
    <>
      {isMax && (
        <Crown
          className={size === 'md' ? 'w-3 h-3 shrink-0' : 'w-2.5 h-2.5 shrink-0'}
        />
      )}
      <span>{labelText}</span>
    </>
  );

  const rankLabel = `${labelText} · ${badgeStyle.config.titleAr}`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={rankLabel}
        aria-label={ariaLabel || `المستوى ${levelInfo.level} — ${badgeStyle.config.titleAr}`}
        dir="ltr"
        style={badgeStyle.style}
        className={`${baseClass} cursor-pointer active:scale-95 transition-transform`}
      >
        {badgeInner}
      </button>
    );
  }

  return (
    <span
      dir="ltr"
      title={rankLabel}
      aria-label={`المستوى ${levelInfo.level} — ${badgeStyle.config.titleAr}`}
      style={badgeStyle.style}
      className={baseClass}
    >
      {badgeInner}
    </span>
  );
};

export default LevelBadge;
