import { EvaPost, EvaReel } from '../types';
import {
  LEVEL_CONFIG,
  LEVEL_TIERS_LIST,
  MAX_LEVEL,
  LevelConfigEntry,
} from './levelConfig';

export interface LevelInfoResult {
  level: number;
  isMaxLevel: boolean;
  progressPercentage: number;
  pointsToNext: number;
  minXp: number;
  nextLevelXp: number;
  currentLevelXp: number;
  levelSpanXp: number;
  config: LevelConfigEntry;
  nextConfig: LevelConfigEntry;
}

/**
 * Calculates level info based strictly on user points (capped at Level 24).
 */
export function getLevelInfo(points = 0): LevelInfoResult {
  const safePoints = Math.max(0, Math.floor(Number(points) || 0));

  let activeTier = LEVEL_TIERS_LIST[0];
  for (let i = LEVEL_TIERS_LIST.length - 1; i >= 0; i--) {
    if (safePoints >= LEVEL_TIERS_LIST[i].minXp) {
      activeTier = LEVEL_TIERS_LIST[i];
      break;
    }
  }

  const level = Math.min(activeTier.level, MAX_LEVEL);
  const isMaxLevel = level >= MAX_LEVEL;
  const config = LEVEL_CONFIG[level];
  const nextConfig = isMaxLevel ? config : LEVEL_CONFIG[level + 1];

  const levelSpanXp = isMaxLevel ? 0 : Math.max(1, config.nextLevelXp - config.minXp);
  const currentLevelXp = isMaxLevel ? 0 : Math.max(0, safePoints - config.minXp);
  const progressPercentage = isMaxLevel
    ? 100
    : Math.min(99, Math.max(0, Math.floor((currentLevelXp / levelSpanXp) * 100)));
  const pointsToNext = isMaxLevel ? 0 : Math.max(0, config.nextLevelXp - safePoints);

  return {
    level,
    isMaxLevel,
    progressPercentage,
    pointsToNext,
    minXp: config.minXp,
    nextLevelXp: config.nextLevelXp,
    currentLevelXp,
    levelSpanXp,
    config,
    nextConfig,
  };
}

/**
 * Calculates an engagement score for a post based on likes, comments, and freshness (time decay).
 * Formula: score = (likes_count * 2) + (comments_count * 3) - (hoursSincePosted * 0.5)
 */
export function calculatePostEngagementScore(post: EvaPost): number {
  const p = post as any;
  const likes = Number(p.likes_count ?? p.likesCount ?? (Array.isArray(p.likes) ? p.likes.length : 0));
  const comments = Number(p.comments_count ?? p.commentsCount ?? (Array.isArray(p.comments) ? p.comments.length : 0));
  
  const createdAt = p.created_at || p.createdAt || new Date().toISOString();
  const createdTime = new Date(createdAt).getTime();
  const hoursSincePosted = isNaN(createdTime) ? 0 : Math.max(0, (Date.now() - createdTime) / (1000 * 60 * 60));

  return likes * 2 + comments * 3 - hoursSincePosted * 0.5;
}

/**
 * Ranks and interleaves (mixes up) posts so that posts from the same author are not clumped together.
 */
export function rankAndInterleavePosts(posts: EvaPost[]): EvaPost[] {
  if (!posts || posts.length === 0) return [];

  // 1. Calculate score for each post and sort by score descending
  const scored = posts.map((post) => ({
    post,
    score: calculatePostEngagementScore(post),
  }));

  scored.sort((a, b) => b.score - a.score);

  const rankedPosts = scored.map((s) => s.post);

  // 2. Interleave: Prevent more than 2 consecutive posts from the exact same author
  const result: EvaPost[] = [];
  const pool = [...rankedPosts];

  while (pool.length > 0) {
    const lastAuthorId = result.length > 0 ? String((result[result.length - 1] as any).user_id || result[result.length - 1].author?.id || '') : null;
    const secondLastAuthorId = result.length > 1 ? String((result[result.length - 2] as any).user_id || result[result.length - 2].author?.id || '') : null;

    let candidateIndex = 0;
    if (lastAuthorId && lastAuthorId === secondLastAuthorId) {
      // Find the first post in pool with a different author
      const diffIndex = pool.findIndex((p) => {
        const aid = String((p as any).user_id || p.author?.id || '');
        return aid !== lastAuthorId;
      });
      if (diffIndex !== -1) {
        candidateIndex = diffIndex;
      }
    }

    result.push(pool.splice(candidateIndex, 1)[0]);
  }

  return result;
}

/**
 * Shuffles an array randomly using Fisher-Yates shuffle algorithm (for exploratory Reels).
 */
export function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
