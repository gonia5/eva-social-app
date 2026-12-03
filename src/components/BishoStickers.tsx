import React, { useId, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Clock, X } from 'lucide-react';
import { STORY_MOOD_STICKERS } from '../utils/storyEdits';

export type BishoStickerPackId = 'chibi' | 'pearl_emoji' | 'badges';

export interface BishoStickerMeta {
  id: string;
  pack: BishoStickerPackId;
  labelAr: string;
  aspect?: 'square' | 'wide';
  badgeText?: string;
  badgeIcon?: string;
  badgeAccent?: string;
  badgeGlow?: string;
}

export interface BishoStickerPack {
  id: BishoStickerPackId;
  titleAr: string;
  items: readonly BishoStickerMeta[];
}

export const BISHO_STICKER_PACKS: readonly BishoStickerPack[] = [
  {
    id: 'chibi',
    titleAr: 'تشيبي بيشو',
    items: [
      { id: 'chibi_starry', pack: 'chibi', labelAr: 'مُبهر' },
      { id: 'chibi_coffee', pack: 'chibi', labelAr: 'رايق' },
      { id: 'chibi_royal', pack: 'chibi', labelAr: 'فخم' },
      { id: 'chibi_shy', pack: 'chibi', labelAr: 'خجول' },
      { id: 'chibi_shock', pack: 'chibi', labelAr: 'مصدوم' },
      { id: 'chibi_sleepy', pack: 'chibi', labelAr: 'نعسان' },
      { id: 'chibi_wave', pack: 'chibi', labelAr: 'أهلاً' },
      { id: 'chibi_think', pack: 'chibi', labelAr: 'ممم...' },
      { id: 'chibi_bravo', pack: 'chibi', labelAr: 'برافو' },
      { id: 'chibi_pout', pack: 'chibi', labelAr: 'زعلان لطيف' },
    ],
  },
  {
    id: 'pearl_emoji',
    titleAr: 'إيموجي اللؤلؤ',
    items: [
      { id: 'emoji_pearl_heart', pack: 'pearl_emoji', labelAr: 'قلب لؤلؤي' },
      { id: 'emoji_violet_fire', pack: 'pearl_emoji', labelAr: 'حماس' },
      { id: 'emoji_crystal_crown', pack: 'pearl_emoji', labelAr: 'ملكي' },
      { id: 'emoji_star_eyes', pack: 'pearl_emoji', labelAr: 'انبهار' },
      { id: 'emoji_laugh_glass', pack: 'pearl_emoji', labelAr: 'ضحك' },
      { id: 'emoji_cool_neon', pack: 'pearl_emoji', labelAr: 'هيبة' },
      { id: 'emoji_night_moon', pack: 'pearl_emoji', labelAr: 'ليلي' },
      { id: 'emoji_glass_butterfly', pack: 'pearl_emoji', labelAr: 'فراشة' },
      { id: 'emoji_sparkle_burst', pack: 'pearl_emoji', labelAr: 'بريق بيشو' },
      { id: 'emoji_sakura', pack: 'pearl_emoji', labelAr: 'ساكورا' },
      { id: 'emoji_diamond_100', pack: 'pearl_emoji', labelAr: '100%' },
      { id: 'emoji_halo_smile', pack: 'pearl_emoji', labelAr: 'ملاك' },
    ],
  },
  {
    id: 'badges',
    titleAr: 'عبارات بيشو',
    items: [
      {
        id: 'badge_fakhamah',
        pack: 'badges',
        labelAr: 'فخامة 👑',
        aspect: 'wide',
        badgeText: 'فخامة',
        badgeIcon: '👑',
        badgeAccent: 'from-amber-200/35 via-violet-300/25 to-fuchsia-300/35',
        badgeGlow: 'rgba(251, 191, 36, 0.28)',
      },
      {
        id: 'badge_rayeq',
        pack: 'badges',
        labelAr: 'رايق ✨',
        aspect: 'wide',
        badgeText: 'رايق',
        badgeIcon: '✨',
        badgeAccent: 'from-violet-300/35 via-fuchsia-300/25 to-sky-300/30',
        badgeGlow: 'rgba(192, 132, 252, 0.3)',
      },
      {
        id: 'badge_night',
        pack: 'badges',
        labelAr: 'أجواء ليلية 🌙',
        aspect: 'wide',
        badgeText: 'أجواء ليلية',
        badgeIcon: '🌙',
        badgeAccent: 'from-indigo-300/35 via-violet-400/25 to-sky-300/35',
        badgeGlow: 'rgba(129, 140, 248, 0.32)',
      },
      {
        id: 'badge_yasalam',
        pack: 'badges',
        labelAr: 'يا سلام 💫',
        aspect: 'wide',
        badgeText: 'يا سلام',
        badgeIcon: '💫',
        badgeAccent: 'from-fuchsia-300/35 via-pink-300/25 to-amber-200/35',
        badgeGlow: 'rgba(244, 114, 182, 0.3)',
      },
      {
        id: 'badge_nawarto',
        pack: 'badges',
        labelAr: 'نورتوا 🤍',
        aspect: 'wide',
        badgeText: 'نورتوا',
        badgeIcon: '🤍',
        badgeAccent: 'from-white/40 via-purple-200/25 to-rose-200/30',
        badgeGlow: 'rgba(248, 250, 252, 0.26)',
      },
      {
        id: 'badge_thoog',
        pack: 'badges',
        labelAr: 'ذوق عالي 💎',
        aspect: 'wide',
        badgeText: 'ذوق عالي',
        badgeIcon: '💎',
        badgeAccent: 'from-cyan-200/35 via-violet-300/25 to-fuchsia-300/35',
        badgeGlow: 'rgba(103, 232, 249, 0.28)',
      },
      {
        id: 'badge_hodo',
        pack: 'badges',
        labelAr: 'لحظة هدوء ☕',
        aspect: 'wide',
        badgeText: 'لحظة هدوء',
        badgeIcon: '☕',
        badgeAccent: 'from-amber-200/30 via-rose-200/25 to-violet-300/30',
        badgeGlow: 'rgba(253, 186, 116, 0.25)',
      },
      {
        id: 'badge_fast',
        pack: 'badges',
        labelAr: 'على السريع ⚡',
        aspect: 'wide',
        badgeText: 'على السريع',
        badgeIcon: '⚡',
        badgeAccent: 'from-yellow-200/35 via-fuchsia-300/25 to-violet-300/35',
        badgeGlow: 'rgba(250, 204, 21, 0.28)',
      },
    ],
  },
] as const;

export const BISHO_STICKERS_MAP: Record<string, BishoStickerMeta> = BISHO_STICKER_PACKS.reduce(
  (acc, pack) => {
    for (const item of pack.items) {
      acc[item.id] = item;
    }
    return acc;
  },
  {} as Record<string, BishoStickerMeta>
);

const BISHO_STICKER_MSG_REGEX = /^\[\[bisho_sticker:([a-z0-9_]+)\]\]$/i;

export function encodeBishoStickerMessage(stickerId: string): string {
  return `[[bisho_sticker:${stickerId}]]`;
}

export function parseBishoStickerMessage(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.trim().match(BISHO_STICKER_MSG_REGEX);
  if (!match) return null;
  const id = match[1];
  return BISHO_STICKERS_MAP[id] ? id : null;
}

/* ============================================================================
   PACK 1: CHIBI ANIME REACTION STICKERS (10 Handcrafted Pearl-Lineart SVGs)
   ============================================================================ */

const ChibiStickerArtwork: React.FC<{
  id: string;
  size: number;
  animated: boolean;
  uid: string;
}> = ({ id, size, animated, uid }) => {
  const skinGrad = `${uid}-skin`;
  const hairGrad = `${uid}-hair`;
  const hairShade = `${uid}-hshade`;
  const outfitGrad = `${uid}-outfit`;
  const auraGrad = `${uid}-aura`;
  const eyeGrad = `${uid}-eye`;
  const goldGrad = `${uid}-gold`;

  const line = '#3D2658';
  const softLine = '#5A3A7A';
  const floatCls = animated ? 'bisho-stk-float' : '';
  const twinkleCls = animated ? 'bisho-stk-twinkle' : '';

  // Base chibi silhouette shared with bespoke expressions & props per sticker
  const renderEyesAndMouth = () => {
    switch (id) {
      case 'chibi_starry':
        return (
          <>
            {/* Sparkling Wide Starry Anime Eyes */}
            <ellipse cx="45.5" cy="60.5" rx="7.6" ry="8.4" fill={`url(#${eyeGrad})`} />
            <ellipse cx="74.5" cy="60.5" rx="7.6" ry="8.4" fill={`url(#${eyeGrad})`} />
            <path d="M37.5 55.2 Q45.5 50.8 53.3 55.2" fill="none" stroke={line} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M66.7 55.2 Q74.5 50.8 82.5 55.2" fill="none" stroke={line} strokeWidth="2.4" strokeLinecap="round" />
            {/* Lower iridescent crescent */}
            <path d="M40.5 64.5 Q45.5 68.5 50.5 64.5" fill="none" stroke="#F0ABFC" strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />
            <path d="M69.5 64.5 Q74.5 68.5 79.5 64.5" fill="none" stroke="#F0ABFC" strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />
            {/* Golden 4-point star pupils */}
            <path
              className={twinkleCls}
              d="M45.5 54.4 L47.2 58.6 L51.4 60.2 L47.2 61.8 L45.5 66 L43.8 61.8 L39.6 60.2 L43.8 58.6 Z"
              fill={`url(#${goldGrad})`}
            />
            <path
              className={twinkleCls}
              d="M74.5 54.4 L76.2 58.6 L80.4 60.2 L76.2 61.8 L74.5 66 L72.8 61.8 L68.6 60.2 L72.8 58.6 Z"
              fill={`url(#${goldGrad})`}
            />
            <circle cx="42.2" cy="56.5" r="2.1" fill="#FFFFFF" />
            <circle cx="71.2" cy="56.5" r="2.1" fill="#FFFFFF" />
            {/* Blush */}
            <ellipse cx="36.5" cy="68" rx="5" ry="2.7" fill="#FB7185" opacity="0.34" />
            <ellipse cx="83.5" cy="68" rx="5" ry="2.7" fill="#FB7185" opacity="0.34" />
            {/* Joyful open smile */}
            <path d="M55.5 71 Q60 77.5 64.5 71 Z" fill="#F472B6" stroke={line} strokeWidth="1.7" strokeLinejoin="round" />
            {/* Floating outer sparkles */}
            <path className={twinkleCls} d="M21 31 L23.5 36.5 L29 39 L23.5 41.5 L21 47 L18.5 41.5 L13 39 L18.5 36.5 Z" fill={`url(#${goldGrad})`} />
            <path className={twinkleCls} style={{ animationDelay: '0.6s' }} d="M98 28 L100 32.5 L104.5 34.5 L100 36.5 L98 41 L96 36.5 L91.5 34.5 L96 32.5 Z" fill="#FDE68A" />
            <circle className={twinkleCls} style={{ animationDelay: '0.3s' }} cx="96" cy="52" r="2.2" fill="#E9D5FF" />
          </>
        );

      case 'chibi_coffee':
        return (
          <>
            {/* Cozy peaceful closed happy eyes */}
            <path d="M39.5 60.5 Q45.5 55.5 51.5 60.5" fill="none" stroke={line} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M68.5 60.5 Q74.5 55.5 80.5 60.5" fill="none" stroke={line} strokeWidth="2.4" strokeLinecap="round" />
            {/* Warm blush */}
            <ellipse cx="38" cy="66.5" rx="5.2" ry="2.6" fill="#FB7185" opacity="0.35" />
            <ellipse cx="82" cy="66.5" rx="5.2" ry="2.6" fill="#FB7185" opacity="0.35" />
            {/* Serene smile */}
            <path d="M56 69.5 Q60 73 64 69.5" fill="none" stroke={line} strokeWidth="1.9" strokeLinecap="round" />
            {/* Cozy Ceramic Pearl Cup held in front */}
            <g>
              <path d="M44 79 L76 79 L73.5 98.5 Q73 102 69 102 L51 102 Q47 102 46.5 98.5 Z" fill="#FFFDF9" stroke={line} strokeWidth="1.9" strokeLinejoin="round" />
              <path d="M75.5 83.5 C82.5 83.5 82.5 94.5 74.5 94.5" fill="none" stroke={line} strokeWidth="2.2" strokeLinecap="round" />
              <path d="M46.5 85 L73.5 85 L72.5 91.5 L47.5 91.5 Z" fill="#DDD6FE" opacity="0.85" />
              {/* Tiny heart/star emblem on mug */}
              <circle cx="60" cy="88.3" r="2.2" fill="#A855F7" />
              {/* Little chibi hands holding mug */}
              <ellipse cx="44.5" cy="91" rx="5" ry="4.2" fill={`url(#${skinGrad})`} stroke={line} strokeWidth="1.7" />
              <ellipse cx="75.5" cy="91" rx="5" ry="4.2" fill={`url(#${skinGrad})`} stroke={line} strokeWidth="1.7" />
              {/* Rising warm steam wisps */}
              <path className={animated ? 'bisho-stk-zzz' : ''} d="M53 75 Q50.5 70 53.5 65.5" fill="none" stroke="#E9D5FF" strokeWidth="2" strokeLinecap="round" opacity="0.9" />
              <path className={animated ? 'bisho-stk-zzz' : ''} style={{ animationDelay: '0.5s' }} d="M62 74 Q64.5 68.5 61.5 63.5" fill="none" stroke="#FDE68A" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
            </g>
          </>
        );

      case 'chibi_royal':
        return (
          <>
            {/* Sleek tinted violet-glass sunglasses */}
            <g>
              <rect x="34.5" y="53.5" width="22" height="14.5" rx="6.5" fill="#2E1065" stroke="#E9D5FF" strokeWidth="1.8" />
              <rect x="63.5" y="53.5" width="22" height="14.5" rx="6.5" fill="#2E1065" stroke="#E9D5FF" strokeWidth="1.8" />
              <path d="M56.5 59.5 Q60 57.5 63.5 59.5" fill="none" stroke="#E9D5FF" strokeWidth="2.1" strokeLinecap="round" />
              {/* Diagonal glossy reflections on lenses */}
              <path d="M39 65 L45 55.5" stroke="#F5D0FE" strokeWidth="2.4" strokeLinecap="round" opacity="0.7" />
              <path d="M44 65 L48 58.5" stroke="#FFFFFF" strokeWidth="1.3" strokeLinecap="round" opacity="0.8" />
              <path d="M68 65 L74 55.5" stroke="#F5D0FE" strokeWidth="2.4" strokeLinecap="round" opacity="0.7" />
              <path d="M73 65 L77 58.5" stroke="#FFFFFF" strokeWidth="1.3" strokeLinecap="round" opacity="0.8" />
            </g>
            {/* Confident smirk */}
            <path d="M55.5 73 Q61 75.5 66 71.5" fill="none" stroke={line} strokeWidth="2" strokeLinecap="round" />
            {/* Tiny floating luxury pearl & gold crown */}
            <g className={floatCls}>
              <path
                d="M46 21 L49.5 11.5 L55.5 16.5 L60 8.5 L64.5 16.5 L70.5 11.5 L74 21 Z"
                fill={`url(#${goldGrad})`}
                stroke={line}
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
              <circle cx="60" cy="17.2" r="2.1" fill="#F5D0FE" />
              <circle cx="52.5" cy="18.2" r="1.4" fill="#FFFFFF" />
              <circle cx="67.5" cy="18.2" r="1.4" fill="#FFFFFF" />
            </g>
            <path className={twinkleCls} d="M95 25 L97 29 L101 31 L97 33 L95 37 L93 33 L89 31 L93 29 Z" fill="#FDE68A" />
          </>
        );

      case 'chibi_shy':
        return (
          <>
            {/* Soft shy anime eyes */}
            <ellipse cx="46" cy="61" rx="6.2" ry="7.2" fill={`url(#${eyeGrad})`} />
            <ellipse cx="74" cy="61" rx="6.2" ry="7.2" fill={`url(#${eyeGrad})`} />
            <path d="M39.5 55.5 Q46 52.5 52.5 56" fill="none" stroke={line} strokeWidth="2.1" strokeLinecap="round" />
            <path d="M67.5 56 Q74 52.5 80.5 55.5" fill="none" stroke={line} strokeWidth="2.1" strokeLinecap="round" />
            <circle cx="43.5" cy="58" r="2.2" fill="#FFFFFF" />
            <circle cx="71.5" cy="58" r="2.2" fill="#FFFFFF" />
            <circle cx="48.5" cy="64" r="1.1" fill="#F5D0FE" />
            <circle cx="76.5" cy="64" r="1.1" fill="#F5D0FE" />
            {/* Soft shy brows */}
            <path d="M40 49.5 Q45.5 47.5 50 50" fill="none" stroke={softLine} strokeWidth="1.7" strokeLinecap="round" />
            <path d="M70 50 Q74.5 47.5 80 49.5" fill="none" stroke={softLine} strokeWidth="1.7" strokeLinecap="round" />
            {/* Rosy blush with cute anime diagonal hatch marks */}
            <ellipse cx="37.5" cy="68.5" rx="6.2" ry="3.4" fill="#FB7185" opacity="0.45" />
            <ellipse cx="82.5" cy="68.5" rx="6.2" ry="3.4" fill="#FB7185" opacity="0.45" />
            <path d="M35.5 67.5 L34.2 70 M38.5 67.5 L37.2 70" stroke="#F43F5E" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
            <path d="M81.5 67.5 L80.2 70 M84.5 67.5 L83.2 70" stroke="#F43F5E" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
            {/* Bashful tiny curved smile */}
            <path d="M56.5 72 Q60 74.5 63.5 72" fill="none" stroke={line} strokeWidth="1.8" strokeLinecap="round" />
            {/* Glistening crystal sweatdrop */}
            <path
              className={floatCls}
              d="M89.5 41 C93.5 47.5 93.5 52.5 89.5 53.5 C85.5 52.5 85.5 47.5 89.5 41 Z"
              fill="#BAE6FD"
              stroke="#38BDF8"
              strokeWidth="1.4"
            />
            <ellipse cx="88.3" cy="48.5" rx="1.1" ry="2.1" fill="#FFFFFF" opacity="0.9" />
          </>
        );

      case 'chibi_shock':
        return (
          <>
            {/* Wide comic anime shock eyes */}
            <circle cx="45.5" cy="60.5" r="8.2" fill="#FFFFFF" stroke={line} strokeWidth="2.1" />
            <circle cx="74.5" cy="60.5" r="8.2" fill="#FFFFFF" stroke={line} strokeWidth="2.1" />
            <circle cx="45.5" cy="60.5" r="3.4" fill="#4C1D95" />
            <circle cx="74.5" cy="60.5" r="3.4" fill="#4C1D95" />
            <circle cx="44" cy="59" r="1.2" fill="#FFFFFF" />
            <circle cx="73" cy="59" r="1.2" fill="#FFFFFF" />
            {/* High startled brows */}
            <path d="M39 48.5 Q45.5 44.5 51.5 47.5" fill="none" stroke={line} strokeWidth="1.9" strokeLinecap="round" />
            <path d="M68.5 47.5 Q74.5 44.5 81 48.5" fill="none" stroke={line} strokeWidth="1.9" strokeLinecap="round" />
            {/* Surprised O mouth */}
            <ellipse cx="60" cy="74" rx="4.6" ry="5.5" fill="#F472B6" stroke={line} strokeWidth="1.8" />
            {/* Comic electric spark bolt */}
            <path
              className={twinkleCls}
              d="M95 25 L88 38 L94 38 L89 50 L102 35 L95.5 35 Z"
              fill={`url(#${goldGrad})`}
              stroke={line}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <path d="M21 36 L27 40 M18 45 L25 46" stroke="#F472B6" strokeWidth="2.2" strokeLinecap="round" />
          </>
        );

      case 'chibi_sleepy':
        return (
          <>
            {/* Half-closed sleepy anime eyes */}
            <path d="M38.5 60 Q45.5 63.5 52.5 60" fill="none" stroke={line} strokeWidth="2.3" strokeLinecap="round" />
            <path d="M67.5 60 Q74.5 63.5 81.5 60" fill="none" stroke={line} strokeWidth="2.3" strokeLinecap="round" />
            <path d="M40 62.5 Q45.5 66 51 62.5" fill="none" stroke="#A78BFA" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
            <path d="M69 62.5 Q74.5 66 80 62.5" fill="none" stroke="#A78BFA" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
            {/* Soft blush */}
            <ellipse cx="38" cy="68" rx="4.8" ry="2.4" fill="#FB7185" opacity="0.3" />
            <ellipse cx="82" cy="68" rx="4.8" ry="2.4" fill="#FB7185" opacity="0.3" />
            {/* Tiny sleepy yawn */}
            <ellipse cx="60" cy="72.5" rx="3.4" ry="4" fill="#F9A8D4" stroke={line} strokeWidth="1.7" />
            {/* Floating Zzz */}
            <g className={animated ? 'bisho-stk-zzz' : ''}>
              <text x="86" y="39" fill="#E9D5FF" stroke={line} strokeWidth="0.9" fontSize="13" fontWeight="900" fontFamily="sans-serif">
                Z
              </text>
              <text x="95" y="29" fill="#C4B5FD" stroke={line} strokeWidth="0.7" fontSize="10" fontWeight="900" fontFamily="sans-serif">
                z
              </text>
              <text x="102" y="22" fill="#F5D0FE" stroke={line} strokeWidth="0.5" fontSize="7.5" fontWeight="800" fontFamily="sans-serif">
                z
              </text>
            </g>
          </>
        );

      case 'chibi_wave':
        return (
          <>
            {/* Cheerful winking eye + sparkling open eye */}
            <ellipse cx="45.5" cy="60.5" rx="6.6" ry="7.6" fill={`url(#${eyeGrad})`} />
            <path d="M38.5 55.2 Q45.5 51.5 52.5 55.2" fill="none" stroke={line} strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="43.2" cy="57.8" r="2.2" fill="#FFFFFF" />
            <circle cx="48" cy="63.6" r="1.2" fill="#F5D0FE" />
            {/* Happy wink on right eye */}
            <path d="M68 60.5 Q74.5 55 81 60.5" fill="none" stroke={line} strokeWidth="2.5" strokeLinecap="round" />
            {/* Blush */}
            <ellipse cx="37" cy="68" rx="4.8" ry="2.5" fill="#FB7185" opacity="0.34" />
            <ellipse cx="83" cy="68" rx="4.8" ry="2.5" fill="#FB7185" opacity="0.34" />
            {/* Warm happy smile */}
            <path d="M54.5 70.5 Q60 76.5 65.5 70.5" fill="none" stroke={line} strokeWidth="2.1" strokeLinecap="round" />
            {/* Waving chibi hand on right side */}
            <g className={animated ? 'bisho-stk-flicker' : ''}>
              <path
                d="M90 77 C86 71 88 61 93.5 60 C97 59.5 99.5 63.5 98.5 69 C101 66 105 68 103.5 73 C102 79 95.5 83.5 90 77 Z"
                fill={`url(#${skinGrad})`}
                stroke={line}
                strokeWidth="1.9"
                strokeLinejoin="round"
              />
            </g>
            {/* Floating pearl stars */}
            <path className={twinkleCls} d="M22 33 L24 37.5 L28.5 39.5 L24 41.5 L22 46 L20 41.5 L15.5 39.5 L20 37.5 Z" fill="#F5D0FE" />
            <path className={twinkleCls} style={{ animationDelay: '0.5s' }} d="M98 42 L99.6 45.6 L103.2 47.2 L99.6 48.8 L98 52.4 L96.4 48.8 L92.8 47.2 L96.4 45.6 Z" fill="#FDE68A" />
          </>
        );

      case 'chibi_think':
        return (
          <>
            {/* Upward glancing curious eyes */}
            <ellipse cx="45.5" cy="60.5" rx="6.4" ry="7.2" fill="#FFFFFF" stroke={line} strokeWidth="1.7" />
            <ellipse cx="74.5" cy="60.5" rx="6.4" ry="7.2" fill="#FFFFFF" stroke={line} strokeWidth="1.7" />
            <circle cx="47.5" cy="58.2" r="4.2" fill={`url(#${eyeGrad})`} />
            <circle cx="76.5" cy="58.2" r="4.2" fill={`url(#${eyeGrad})`} />
            <circle cx="46" cy="56.4" r="1.5" fill="#FFFFFF" />
            <circle cx="75" cy="56.4" r="1.5" fill="#FFFFFF" />
            {/* One raised brow */}
            <path d="M39 50.5 Q45.5 49 51 50.5" fill="none" stroke={line} strokeWidth="1.8" strokeLinecap="round" />
            <path d="M68.5 48 Q74.5 44.5 81 47.5" fill="none" stroke={line} strokeWidth="1.8" strokeLinecap="round" />
            {/* Thoughtful wavy mouth */}
            <path d="M56 72 Q58.5 70.5 60.5 72 Q62.5 73.5 65 71.5" fill="none" stroke={line} strokeWidth="1.9" strokeLinecap="round" />
            {/* Cute chibi hand touching chin */}
            <path
              d="M54 84 C54 78.5 58 75 61 76 C63.5 76.8 63 82 61 86 L55.5 88 Z"
              fill={`url(#${skinGrad})`}
              stroke={line}
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            {/* Glowing floating question mark */}
            <g className={floatCls}>
              <text
                x="89"
                y="41"
                fill={`url(#${goldGrad})`}
                stroke={line}
                strokeWidth="1.1"
                fontSize="24"
                fontWeight="900"
                fontFamily="sans-serif"
              >
                ?
              </text>
            </g>
          </>
        );

      case 'chibi_bravo':
        return (
          <>
            {/* Radiant happy arc eyes */}
            <path d="M38.5 60 Q45.5 53.5 52.5 60" fill="none" stroke={line} strokeWidth="2.5" strokeLinecap="round" />
            <path d="M67.5 60 Q74.5 53.5 81.5 60" fill="none" stroke={line} strokeWidth="2.5" strokeLinecap="round" />
            <ellipse cx="37" cy="67" rx="5.2" ry="2.7" fill="#FB7185" opacity="0.38" />
            <ellipse cx="83" cy="67" rx="5.2" ry="2.7" fill="#FB7185" opacity="0.38" />
            <path d="M54 69.5 Q60 77 66 69.5 Z" fill="#F472B6" stroke={line} strokeWidth="1.8" strokeLinejoin="round" />
            {/* Clapping hands in front */}
            <g className={animated ? 'bisho-stk-pulse' : ''}>
              <ellipse cx="52" cy="87" rx="6.2" ry="5" transform="rotate(-18 52 87)" fill={`url(#${skinGrad})`} stroke={line} strokeWidth="1.8" />
              <ellipse cx="68" cy="87" rx="6.2" ry="5" transform="rotate(18 68 87)" fill={`url(#${skinGrad})`} stroke={line} strokeWidth="1.8" />
              <path d="M60 79 L60 75 M54 80 L51 77 M66 80 L69 77" stroke="#FDE68A" strokeWidth="2.1" strokeLinecap="round" />
            </g>
            {/* Warm luminous aura rays */}
            <path className={twinkleCls} d="M21 28 L23.2 33 L28.2 35.2 L23.2 37.4 L21 42.4 L18.8 37.4 L13.8 35.2 L18.8 33 Z" fill="#FDE68A" />
            <path className={twinkleCls} style={{ animationDelay: '0.45s' }} d="M98 29 L100.2 34 L105.2 36.2 L100.2 38.4 L98 43.4 L95.8 38.4 L90.8 36.2 L95.8 34 Z" fill="#F5D0FE" />
          </>
        );

      case 'chibi_pout':
      default:
        return (
          <>
            {/* Cute furrowed pout eyes */}
            <ellipse cx="45.5" cy="61.5" rx="6.3" ry="6.8" fill={`url(#${eyeGrad})`} />
            <ellipse cx="74.5" cy="61.5" rx="6.3" ry="6.8" fill={`url(#${eyeGrad})`} />
            <circle cx="43.5" cy="59" r="2" fill="#FFFFFF" />
            <circle cx="72.5" cy="59" r="2" fill="#FFFFFF" />
            {/* Furrowed cute brows */}
            <path d="M39 51.5 L52 55.2" fill="none" stroke={line} strokeWidth="2.2" strokeLinecap="round" />
            <path d="M81 51.5 L68 55.2" fill="none" stroke={line} strokeWidth="2.2" strokeLinecap="round" />
            {/* Puffed rosy anime cheeks */}
            <circle cx="38" cy="69.5" r="5.6" fill="#FB7185" opacity="0.46" />
            <circle cx="82" cy="69.5" r="5.6" fill="#FB7185" opacity="0.46" />
            {/* Cute pout mouth */}
            <path d="M56.5 73 Q60 70 63.5 73" fill="none" stroke={line} strokeWidth="2" strokeLinecap="round" />
            {/* Comic white steam puff */}
            <g className={floatCls}>
              <path
                d="M92 38 C89 35 91.5 29.5 96 30.5 C98 26.5 104 28 104 32.5 C107.5 33.5 107 39 102.5 39.5 L94.5 39.5 Z"
                fill="#FFFFFF"
                stroke="#C4B5FD"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </g>
          </>
        );
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{
        filter: 'drop-shadow(0 6px 14px rgba(124, 58, 237, 0.28)) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.22))',
      }}
      aria-label={BISHO_STICKERS_MAP[id]?.labelAr || 'ملصق بيشو'}
    >
      <defs>
        <radialGradient id={auraGrad} cx="50%" cy="45%" r="52%">
          <stop offset="0%" stopColor="#F5D0FE" stopOpacity="0.45" />
          <stop offset="65%" stopColor="#A855F7" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={skinGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFF5F0" />
          <stop offset="72%" stopColor="#FFE4DA" />
          <stop offset="100%" stopColor="#F9CFC5" />
        </linearGradient>
        <linearGradient id={hairGrad} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#C4B5FD" />
          <stop offset="48%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#4C1D95" />
        </linearGradient>
        <linearGradient id={hairShade} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6D28D9" />
          <stop offset="100%" stopColor="#3B0764" />
        </linearGradient>
        <linearGradient id={outfitGrad} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F5F3FF" />
          <stop offset="55%" stopColor="#DDD6FE" />
          <stop offset="100%" stopColor="#A78BFA" />
        </linearGradient>
        <linearGradient id={eyeGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2E1065" />
          <stop offset="55%" stopColor="#6D28D9" />
          <stop offset="100%" stopColor="#E879F9" />
        </linearGradient>
        <linearGradient id={goldGrad} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FEF9C3" />
          <stop offset="50%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
      </defs>

      {/* Soft Pearl Glow Backdrop */}
      <circle cx="60" cy="61" r="49" fill={`url(#${auraGrad})`} />

      {/* Die-cut translucent pearl sticker outline backing */}
      <g className={floatCls}>
        <path
          d="M60 19 C39 19 25 34 25 56 C25 69 30 78 36 84 C35 93 41 102 60 102 C79 102 85 93 84 84 C90 78 95 69 95 56 C95 34 81 19 60 19 Z"
          fill="#FFFFFF"
          fillOpacity="0.92"
          stroke="#FFFFFF"
          strokeWidth="6.5"
          strokeLinejoin="round"
        />

        {/* Back hair silhouette */}
        <path
          d="M27.5 55 C26 75 33 88 43 92 L77 92 C87 88 94 75 92.5 55 C91 34 78 21 60 21 C42 21 29 34 27.5 55 Z"
          fill={`url(#${hairShade})`}
          stroke={line}
          strokeWidth="1.9"
          strokeLinejoin="round"
        />

        {/* Chibi shoulders & pearl hoodie collar */}
        <path
          d="M39 95 C40 83 49 79 60 79 C71 79 80 83 81 95 C81.5 99 73 102 60 102 C47 102 38.5 99 39 95 Z"
          fill={`url(#${outfitGrad})`}
          stroke={line}
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <path d="M51 82 Q60 88 69 82" fill="none" stroke="#8B5CF6" strokeWidth="2.1" strokeLinecap="round" />

        {/* Cute anime ears */}
        <ellipse cx="30.5" cy="62" rx="4.2" ry="5.6" fill={`url(#${skinGrad})`} stroke={line} strokeWidth="1.7" />
        <ellipse cx="89.5" cy="62" rx="4.2" ry="5.6" fill={`url(#${skinGrad})`} stroke={line} strokeWidth="1.7" />

        {/* Chibi head & soft jaw */}
        <path
          d="M31.5 56 C31.5 39 43.5 29 60 29 C76.5 29 88.5 39 88.5 56 C88.5 72.5 76.5 82.5 60 82.5 C43.5 82.5 31.5 72.5 31.5 56 Z"
          fill={`url(#${skinGrad})`}
          stroke={line}
          strokeWidth="1.9"
        />

        {/* Front bangs & side locks with cel-shading */}
        <path
          d="M28 54 C28 33 41 21 60 21 C79 21 92 33 92 54 C91 48 87.5 44 85 45 C85.5 51 84.5 58 82.5 62 C82.5 53 80 45 75.5 41 C72 47 67 50 61.5 50.5 C63.5 45.5 62.5 40.5 60 38 C56 44.5 51 48.5 44.5 49 C47 44 47.5 40 46 38.5 C41 44 37.5 51 37.5 62 C35.5 57.5 34.5 50.5 35 45 C32.5 44 29 48 28 54 Z"
          fill={`url(#${hairGrad})`}
          stroke={line}
          strokeWidth="1.9"
          strokeLinejoin="round"
        />

        {/* Signature ahoge tuft */}
        <path
          d="M59 21 C57 14 64 11 68 15 C64 15.5 62 18 62.5 21"
          fill={`url(#${hairGrad})`}
          stroke={line}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Glossy anime hair specular highlight ribbon */}
        <path
          d="M42 32.5 Q51 27.5 60 28.5 Q69 27.5 78 32.5"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.8"
          strokeLinecap="round"
          opacity="0.68"
        />
        <path
          d="M48 35.8 Q53 33.8 57.5 34.5"
          fill="none"
          stroke="#F5D0FE"
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity="0.72"
        />

        {/* Bespoke Expression + Props */}
        {renderEyesAndMouth()}
      </g>
    </svg>
  );
};

/* ============================================================================
   PACK 2: 12 BESPOKE 3D-LOOK GLOSSY PEARL-GLASS EMOJIS
   ============================================================================ */

const PearlEmojiArtwork: React.FC<{
  id: string;
  size: number;
  animated: boolean;
  uid: string;
}> = ({ id, size, animated, uid }) => {
  const g1 = `${uid}-g1`;
  const g2 = `${uid}-g2`;
  const g3 = `${uid}-g3`;
  const glass = `${uid}-glass`;
  const pulseCls = animated ? 'bisho-stk-pulse' : '';
  const floatCls = animated ? 'bisho-stk-float' : '';
  const twinkleCls = animated ? 'bisho-stk-twinkle' : '';

  const renderSphereBase = (stopA: string, stopB: string, stopC: string) => (
    <>
      <defs>
        <radialGradient id={g1} cx="34%" cy="28%" r="72%">
          <stop offset="0%" stopColor={stopA} />
          <stop offset="52%" stopColor={stopB} />
          <stop offset="100%" stopColor={stopC} />
        </radialGradient>
        <linearGradient id={glass} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.88" />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="52" r="40" fill={`url(#${g1})`} stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1.6" />
      {/* Curved top glass specular arc */}
      <ellipse cx="44" cy="27" rx="22" ry="11" transform="rotate(-14 44 27)" fill={`url(#${glass})`} />
      {/* Subtle lower pearl rim bounce */}
      <path d="M26 76 Q50 92 74 76" fill="none" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="2.5" strokeLinecap="round" />
    </>
  );

  let content: React.ReactNode = null;

  switch (id) {
    case 'emoji_pearl_heart':
      content = (
        <g className={pulseCls}>
          <defs>
            <radialGradient id={g1} cx="35%" cy="30%" r="75%">
              <stop offset="0%" stopColor="#FFF0F7" />
              <stop offset="32%" stopColor="#F472B6" />
              <stop offset="72%" stopColor="#A855F7" />
              <stop offset="100%" stopColor="#581C87" />
            </radialGradient>
            <linearGradient id={glass} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M50 86 C46 82 14 62 14 37 C14 23 25 14 37 14 C44.5 14 48.2 18.5 50 22.5 C51.8 18.5 55.5 14 63 14 C75 14 86 23 86 37 C86 62 54 82 50 86 Z"
            fill={`url(#${g1})`}
            stroke="#FCE7F3"
            strokeOpacity="0.65"
            strokeWidth="1.8"
          />
          <path d="M24 35 C24 25 32 20 40 22" fill="none" stroke={`url(#${glass})`} strokeWidth="5.5" strokeLinecap="round" />
          <circle cx="71" cy="29" r="3.5" fill="#FFFFFF" opacity="0.55" />
          <path className={twinkleCls} d="M81 13 L82.8 17.2 L87 19 L82.8 20.8 L81 25 L79.2 20.8 L75 19 L79.2 17.2 Z" fill="#FDF4FF" />
        </g>
      );
      break;

    case 'emoji_violet_fire':
      content = (
        <g className={animated ? 'bisho-stk-flicker' : ''}>
          <defs>
            <linearGradient id={g1} x1="0.5" y1="0" x2="0.5" y2="1">
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="35%" stopColor="#F472B6" />
              <stop offset="72%" stopColor="#9333EA" />
              <stop offset="100%" stopColor="#4C1D95" />
            </linearGradient>
            <radialGradient id={g2} cx="50%" cy="68%" r="48%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="45%" stopColor="#FEF08A" />
              <stop offset="100%" stopColor="#EC4899" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path
            d="M52 10 C56 26 73 35 76 55 C79 73 67 88 50 88 C32 88 21 74 23 56 C24.5 43 32 34 36 27 C37 36 42 40 45 40 C42 29 46 18 52 10 Z"
            fill={`url(#${g1})`}
            stroke="#F5D0FE"
            strokeOpacity="0.6"
            strokeWidth="1.7"
          />
          <path
            d="M50 38 C56 49 65 56 64 68 C63.5 78 57 84 50 84 C41 84 35 77 36 67 C37 58 43 52 46 46 C47 50 49 52 50 38 Z"
            fill={`url(#${g2})`}
          />
          <path d="M32 64 C30 54 33 46 37 40" fill="none" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="3.2" strokeLinecap="round" />
        </g>
      );
      break;

    case 'emoji_crystal_crown':
      content = (
        <g className={floatCls}>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFBEB" />
              <stop offset="45%" stopColor="#FCD34D" />
              <stop offset="85%" stopColor="#D97706" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
            <linearGradient id={g2} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F5D0FE" />
              <stop offset="50%" stopColor="#A855F7" />
              <stop offset="100%" stopColor="#6D28D9" />
            </linearGradient>
          </defs>
          <path
            d="M16 74 L12 34 L33 50 L50 22 L67 50 L88 34 L84 74 C84 78 78 82 50 82 C22 82 16 78 16 74 Z"
            fill={`url(#${g1})`}
            stroke="#FEF3C7"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <rect x="17" y="69" width="66" height="9" rx="4.5" fill="#FDE68A" stroke="#FFFBEB" strokeWidth="1.2" />
          {/* Pearl crown tips */}
          <circle cx="12" cy="31" r="4.5" fill="#FFFDF7" stroke="#FCD34D" strokeWidth="1.5" />
          <circle cx="50" cy="19" r="5.5" fill="#FFFDF7" stroke="#FCD34D" strokeWidth="1.6" />
          <circle cx="88" cy="31" r="4.5" fill="#FFFDF7" stroke="#FCD34D" strokeWidth="1.5" />
          {/* Center violet crystal diamond */}
          <path d="M50 47 L57 57 L50 67 L43 57 Z" fill={`url(#${g2})`} stroke="#FFFFFF" strokeWidth="1.3" />
          <circle cx="31" cy="60" r="3.4" fill="#F472B6" stroke="#FFFFFF" strokeWidth="1" />
          <circle cx="69" cy="60" r="3.4" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1" />
          <path className={twinkleCls} d="M84 15 L86 19.5 L90.5 21.5 L86 23.5 L84 28 L82 23.5 L77.5 21.5 L82 19.5 Z" fill="#FEF9C3" />
        </g>
      );
      break;

    case 'emoji_star_eyes':
      content = (
        <g className={floatCls}>
          {renderSphereBase('#FFFBEB', '#FDE047', '#F59E0B')}
          <defs>
            <linearGradient id={g2} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FDF4FF" />
              <stop offset="50%" stopColor="#C026D3" />
              <stop offset="100%" stopColor="#6D28D9" />
            </linearGradient>
          </defs>
          <path className={twinkleCls} d="M34 36 L37.3 43.2 L44.8 46.5 L37.3 49.8 L34 57 L30.7 49.8 L23.2 46.5 L30.7 43.2 Z" fill={`url(#${g2})`} stroke="#FFFFFF" strokeWidth="1.2" />
          <path className={twinkleCls} style={{ animationDelay: '0.35s' }} d="M66 36 L69.3 43.2 L76.8 46.5 L69.3 49.8 L66 57 L62.7 49.8 L55.2 46.5 L62.7 43.2 Z" fill={`url(#${g2})`} stroke="#FFFFFF" strokeWidth="1.2" />
          <path d="M35 63 Q50 78 65 63 Q50 67 35 63 Z" fill="#7C2D12" stroke="#FFFFFF" strokeOpacity="0.4" strokeWidth="1.2" />
          <path d="M41 70 Q50 75 59 70" fill="#FB7185" />
        </g>
      );
      break;

    case 'emoji_laugh_glass':
      content = (
        <g className={pulseCls}>
          {renderSphereBase('#FFFDF0', '#FDE047', '#EA580C')}
          <path d="M27 45 Q35 37 43 45" fill="none" stroke="#4C1D95" strokeWidth="3.6" strokeLinecap="round" />
          <path d="M57 45 Q65 37 73 45" fill="none" stroke="#4C1D95" strokeWidth="3.6" strokeLinecap="round" />
          {/* Open joyful laugh */}
          <path d="M31 56 Q50 81 69 56 Q50 60 31 56 Z" fill="#581C87" />
          <path d="M36 58 Q50 62 64 58 L62 63 Q50 66 38 63 Z" fill="#FFFFFF" />
          <path d="M41 70 Q50 76 59 70" fill="#F472B6" />
          {/* Translucent cyan crystal teardrops */}
          <path d="M23 50 C14 57 12 67 19 71 C25 73 29 66 23 50 Z" fill="#7DD3FC" stroke="#FFFFFF" strokeWidth="1.4" />
          <path d="M77 50 C86 57 88 67 81 71 C75 73 71 66 77 50 Z" fill="#7DD3FC" stroke="#FFFFFF" strokeWidth="1.4" />
          <circle cx="19" cy="63" r="2" fill="#FFFFFF" opacity="0.85" />
          <circle cx="81" cy="63" r="2" fill="#FFFFFF" opacity="0.85" />
        </g>
      );
      break;

    case 'emoji_cool_neon':
      content = (
        <g className={floatCls}>
          {renderSphereBase('#F5F3FF', '#C4B5FD', '#7C3AED')}
          <defs>
            <linearGradient id={g2} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1E1B4B" />
              <stop offset="50%" stopColor="#3B0764" />
              <stop offset="100%" stopColor="#09090B" />
            </linearGradient>
          </defs>
          {/* Reflective violet-chrome sunglasses */}
          <rect x="16" y="38" width="30" height="20" rx="8" fill={`url(#${g2})`} stroke="#F5D0FE" strokeWidth="2.2" />
          <rect x="54" y="38" width="30" height="20" rx="8" fill={`url(#${g2})`} stroke="#F5D0FE" strokeWidth="2.2" />
          <path d="M46 46 Q50 43 54 46" fill="none" stroke="#F5D0FE" strokeWidth="2.6" />
          <path d="M22 53 L30 41 M28 53 L34 44" stroke="#E879F9" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
          <path d="M60 53 L68 41 M66 53 L72 44" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
          {/* Confident grin */}
          <path d="M39 68 Q51 75 63 65" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
        </g>
      );
      break;

    case 'emoji_night_moon':
      content = (
        <g className={floatCls}>
          <defs>
            <radialGradient id={g1} cx="32%" cy="28%" r="75%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="45%" stopColor="#E9D5FF" />
              <stop offset="82%" stopColor="#A78BFA" />
              <stop offset="100%" stopColor="#6D28D9" />
            </radialGradient>
          </defs>
          <path
            d="M59 16 C36 17 20 35 20 55 C20 75 37 89 58 88 C71 87 82 79 87 68 C78 72 67 71 58 65 C46 57 44 40 52 28 C54 23 56.5 19 59 16 Z"
            fill={`url(#${g1})`}
            stroke="#FFFFFF"
            strokeOpacity="0.7"
            strokeWidth="1.6"
          />
          <path d="M30 48 C30 35 38 25 49 22" fill="none" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="3.5" strokeLinecap="round" />
          <path className={twinkleCls} d="M74 22 L76.6 28 L82.5 30.5 L76.6 33 L74 39 L71.4 33 L65.5 30.5 L71.4 28 Z" fill="#FEF08A" />
          <path className={twinkleCls} style={{ animationDelay: '0.55s' }} d="M64 46 L65.8 50 L69.8 51.8 L65.8 53.6 L64 57.6 L62.2 53.6 L58.2 51.8 L62.2 50 Z" fill="#F5D0FE" />
          <circle className={twinkleCls} style={{ animationDelay: '0.25s' }} cx="84" cy="48" r="2.4" fill="#E0F2FE" />
        </g>
      );
      break;

    case 'emoji_glass_butterfly':
      content = (
        <g className={animated ? 'bisho-stk-flutter' : ''}>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F5D0FE" stopOpacity="0.95" />
              <stop offset="48%" stopColor="#A855F7" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.92" />
            </linearGradient>
            <linearGradient id={g2} x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.95" />
              <stop offset="52%" stopColor="#C084FC" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#F472B6" stopOpacity="0.92" />
            </linearGradient>
          </defs>
          {/* Upper wings */}
          <path d="M50 48 C39 20 12 18 14 40 C16 54 32 58 49 54 Z" fill={`url(#${g1})`} stroke="#FFFFFF" strokeOpacity="0.75" strokeWidth="1.6" />
          <path d="M50 48 C61 20 88 18 86 40 C84 54 68 58 51 54 Z" fill={`url(#${g2})`} stroke="#FFFFFF" strokeOpacity="0.75" strokeWidth="1.6" />
          {/* Lower wings */}
          <path d="M49 54 C32 58 20 71 27 81 C34 89 47 78 49 62 Z" fill={`url(#${g2})`} stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="1.5" />
          <path d="M51 54 C68 58 80 71 73 81 C66 89 53 78 51 62 Z" fill={`url(#${g1})`} stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="1.5" />
          {/* Specular wing glints */}
          <ellipse cx="29" cy="36" rx="7" ry="4" transform="rotate(-20 29 36)" fill="#FFFFFF" opacity="0.5" />
          <ellipse cx="71" cy="36" rx="7" ry="4" transform="rotate(20 71 36)" fill="#FFFFFF" opacity="0.5" />
          {/* Luminous body & antennae */}
          <rect x="47.2" y="34" width="5.6" height="36" rx="2.8" fill="#FAF5FF" stroke="#6D28D9" strokeWidth="1.3" />
          <path d="M48 35 Q43 24 38 22 M52 35 Q57 24 62 22" fill="none" stroke="#E9D5FF" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      );
      break;

    case 'emoji_sparkle_burst':
      content = (
        <g>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="45%" stopColor="#F5D0FE" />
              <stop offset="100%" stopColor="#A855F7" />
            </linearGradient>
            <linearGradient id={g2} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FEF9C3" />
              <stop offset="55%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#F472B6" />
            </linearGradient>
          </defs>
          <path
            className={twinkleCls}
            d="M46 12 L53 38 L79 45 L53 52 L46 78 L39 52 L13 45 L39 38 Z"
            fill={`url(#${g1})`}
            stroke="#FFFFFF"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            className={twinkleCls}
            style={{ animationDelay: '0.5s' }}
            d="M76 54 L80 65 L91 69 L80 73 L76 84 L72 73 L61 69 L72 65 Z"
            fill={`url(#${g2})`}
            stroke="#FFFBEB"
            strokeWidth="1.2"
          />
          <path
            className={twinkleCls}
            style={{ animationDelay: '0.9s' }}
            d="M24 62 L26.5 69 L33.5 71.5 L26.5 74 L24 81 L21.5 74 L14.5 71.5 L21.5 69 Z"
            fill="#E0F2FE"
          />
          <circle cx="76" cy="24" r="3.5" fill="#FDE68A" className={twinkleCls} style={{ animationDelay: '0.25s' }} />
        </g>
      );
      break;

    case 'emoji_sakura':
      content = (
        <g className={floatCls}>
          <defs>
            <radialGradient id={g1} cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor="#FFF5F7" />
              <stop offset="55%" stopColor="#FBCFE8" />
              <stop offset="100%" stopColor="#F472B6" />
            </radialGradient>
            <radialGradient id={g2} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FEF9C3" />
              <stop offset="100%" stopColor="#F59E0B" />
            </radialGradient>
          </defs>
          {[0, 72, 144, 216, 288].map((deg) => (
            <g key={deg} transform={`rotate(${deg} 50 50)`}>
              <path
                d="M50 48 C39 34 38 15 47 13 L50 18 L53 13 C62 15 61 34 50 48 Z"
                fill={`url(#${g1})`}
                stroke="#FFFFFF"
                strokeOpacity="0.78"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </g>
          ))}
          <circle cx="50" cy="50" r="10.5" fill={`url(#${g2})`} stroke="#FFFFFF" strokeWidth="1.6" />
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <circle
              key={deg}
              cx={50 + Math.cos((deg * Math.PI) / 180) * 14}
              cy={50 + Math.sin((deg * Math.PI) / 180) * 14}
              r="2.1"
              fill="#FEF08A"
            />
          ))}
        </g>
      );
      break;

    case 'emoji_diamond_100':
      content = (
        <g className={pulseCls}>
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="32%" stopColor="#F5D0FE" />
              <stop offset="68%" stopColor="#C026D3" />
              <stop offset="100%" stopColor="#6D28D9" />
            </linearGradient>
            <linearGradient id={g3} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="50%" stopColor="#E879F9" />
              <stop offset="100%" stopColor="#FDE047" />
            </linearGradient>
          </defs>
          <text
            x="50"
            y="59"
            textAnchor="middle"
            fontFamily="sans-serif"
            fontSize="40"
            fontWeight="900"
            fontStyle="italic"
            fill={`url(#${g1})`}
            stroke="#FFFFFF"
            strokeWidth="1.8"
            letterSpacing="-2"
          >
            100
          </text>
          <path d="M16 70 Q50 64 84 69" fill="none" stroke={`url(#${g3})`} strokeWidth="5.2" strokeLinecap="round" />
          <path d="M21 80 Q50 75 79 79" fill="none" stroke={`url(#${g3})`} strokeWidth="4.2" strokeLinecap="round" opacity="0.85" />
          <path className={twinkleCls} d="M84 16 L86 21 L91 23 L86 25 L84 30 L82 25 L77 23 L82 21 Z" fill="#FEF9C3" />
        </g>
      );
      break;

    case 'emoji_halo_smile':
    default:
      content = (
        <g className={floatCls}>
          {renderSphereBase('#FFFFFF', '#E9D5FF', '#A78BFA')}
          {/* Floating luminous golden-pearl halo */}
          <ellipse
            cx="50"
            cy="15"
            rx="27"
            ry="7"
            fill="none"
            stroke="#FDE047"
            strokeWidth="4.5"
            style={{ filter: 'drop-shadow(0 0 6px rgba(253, 224, 71, 0.85))' }}
          />
          <ellipse cx="50" cy="15" rx="27" ry="7" fill="none" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.9" />
          {/* Serene smiling arcs */}
          <path d="M30 49 Q37 42 44 49" fill="none" stroke="#4C1D95" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M56 49 Q63 42 70 49" fill="none" stroke="#4C1D95" strokeWidth="3.2" strokeLinecap="round" />
          <ellipse cx="29" cy="59" rx="6" ry="3.2" fill="#FB7185" opacity="0.38" />
          <ellipse cx="71" cy="59" rx="6" ry="3.2" fill="#FB7185" opacity="0.38" />
          <path d="M38 63 Q50 73 62 63" fill="none" stroke="#4C1D95" strokeWidth="3" strokeLinecap="round" />
        </g>
      );
      break;
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{
        filter: 'drop-shadow(0 6px 14px rgba(168, 85, 247, 0.3)) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.25))',
      }}
      aria-label={BISHO_STICKERS_MAP[id]?.labelAr || 'إيموجي لؤلؤي'}
    >
      {content}
    </svg>
  );
};

/* ============================================================================
   PACK 3: 8 LUXURY FROSTED PEARL-GLASS ARABIC MOOD STICKERS
   ============================================================================ */

const PearlMoodBadgeSticker: React.FC<{
  meta: BishoStickerMeta;
  size: number;
  animated: boolean;
}> = ({ meta, size, animated }) => {
  const isCompact = size < 92;
  const fontSizePx = Math.max(12, Math.min(20, Math.round(size * 0.145)));
  const iconSizePx = Math.max(14, Math.min(22, Math.round(size * 0.165)));
  const padX = isCompact ? 12 : 18;
  const padY = isCompact ? 7 : 10;

  return (
    <div
      dir="rtl"
      style={{
        paddingLeft: `${padX}px`,
        paddingRight: `${padX}px`,
        paddingTop: `${padY}px`,
        paddingBottom: `${padY}px`,
        boxShadow: `0 10px 26px -6px rgba(0, 0, 0, 0.55), 0 0 20px -4px ${meta.badgeGlow || 'rgba(192,132,252,0.3)'}, inset 0 1px 0 rgba(255, 255, 255, 0.28)`,
      }}
      className={`relative inline-flex items-center justify-center gap-2 rounded-full bg-[#14101D]/82 backdrop-blur-xl border border-white/25 overflow-hidden select-none whitespace-nowrap ${
        animated ? 'bisho-stk-float' : ''
      }`}
    >
      {/* Subtle iridescent pearl gradient wash */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 bg-gradient-to-l ${
          meta.badgeAccent || 'from-violet-300/30 via-fuchsia-300/20 to-white/20'
        } opacity-65`}
      />
      {/* Animated specular sheen sweep */}
      {animated && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/30 to-transparent bisho-stk-sheen"
        />
      )}
      <span
        style={{ fontSize: `${fontSizePx}px` }}
        className="relative z-10 font-extrabold text-white tracking-tight leading-none drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)]"
      >
        {meta.badgeText || meta.labelAr}
      </span>
      {meta.badgeIcon && (
        <span
          style={{ fontSize: `${iconSizePx}px` }}
          className="relative z-10 leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.4)]"
        >
          {meta.badgeIcon}
        </span>
      )}
    </div>
  );
};

/* ============================================================================
   PUBLIC COMPONENT: <BishoSticker id={id} size={size} animated={true} />
   ============================================================================ */

export interface BishoStickerProps {
  id: string;
  size?: number;
  animated?: boolean;
  className?: string;
}

export const BishoSticker: React.FC<BishoStickerProps> = React.memo(
  ({ id, size = 104, animated = true, className = '' }) => {
    const rawUid = useId();
    const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
    const meta = BISHO_STICKERS_MAP[id];

    if (!meta) return null;

    return (
      <div
        className={`inline-flex items-center justify-center select-none ${className}`}
        style={
          meta.pack === 'badges'
            ? undefined
            : { width: `${size}px`, height: `${size}px` }
        }
      >
        {meta.pack === 'chibi' ? (
          <ChibiStickerArtwork id={id} size={size} animated={animated} uid={uid} />
        ) : meta.pack === 'pearl_emoji' ? (
          <PearlEmojiArtwork id={id} size={size} animated={animated} uid={uid} />
        ) : (
          <PearlMoodBadgeSticker meta={meta} size={size} animated={animated} />
        )}
      </div>
    );
  }
);

BishoSticker.displayName = 'BishoSticker';

/* ============================================================================
   UNIFIED LUXURY PEARL-GLASS STICKER PICKER SHEET (CHAT + STORY EDITOR)
   ============================================================================ */

export type BishoStickerPickerTab = BishoStickerPackId | 'interactive';

export interface BishoStickerPickerProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (sticker: BishoStickerMeta) => void;
  mode?: 'chat' | 'story';
  /** Story-mode interactive tab props */
  liveTimeLabel?: string;
  onSelectTime?: (label: string) => void;
  onSelectMood?: (mood: string) => void;
}

export const BishoStickerPicker: React.FC<BishoStickerPickerProps> = ({
  isOpen,
  onClose,
  onSelect,
  mode = 'chat',
  liveTimeLabel,
  onSelectTime,
  onSelectMood,
}) => {
  const [activeTab, setActiveTab] = useState<BishoStickerPickerTab>('chibi');

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const tabs: Array<{ id: BishoStickerPickerTab; label: string }> = [
    { id: 'chibi', label: 'تشيبي بيشو' },
    { id: 'pearl_emoji', label: 'إيموجي اللؤلؤ' },
    { id: 'badges', label: 'عبارات بيشو' },
    ...(mode === 'story' ? [{ id: 'interactive' as const, label: 'تفاعلي' }] : []),
  ];

  const activePack = BISHO_STICKER_PACKS.find((p) => p.id === activeTab);

  const sheetNode = (
    <div
      dir="rtl"
      onClick={onClose}
      className="fixed inset-0 z-[100005] bg-black/45 backdrop-blur-[3px] flex items-end justify-center bisho-backdrop-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg mx-auto rounded-t-[28px] bg-[#110F18]/94 backdrop-blur-2xl border-t border-white/15 shadow-[0_-16px_48px_rgba(0,0,0,0.65)] flex flex-col max-h-[68dvh] overflow-hidden bisho-sheet-in"
      >
        {/* Top Grab Handle */}
        <div className="pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-white/20" />
        </div>

        {/* Header Row */}
        <div className="px-5 pb-3 pt-1 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-[15px] font-bold text-white leading-tight truncate">
              ملصقات вιѕнσ الحصرية
            </h3>
            <p className="text-[11.5px] text-zinc-400 mt-0.5 truncate">
              تشيبي أنمي · إيموجي اللؤلؤ · عبارات فاخرة
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الملصقات"
            className="w-10 h-10 rounded-full bg-white/8 hover:bg-white/15 text-zinc-200 hover:text-white flex items-center justify-center transition-colors active:scale-90 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Interactive Category Tabs */}
        <div className="px-4 pb-3 shrink-0">
          <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-white/[0.06] border border-white/10 overflow-x-auto no-scrollbar">
            {tabs.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-1 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-[0_4px_14px_rgba(192,38,211,0.4)]'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content Grid */}
        <div className="flex-1 overflow-y-auto scroll-container px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-1">
          {activeTab === 'interactive' && mode === 'story' ? (
            <div className="space-y-4 py-1">
              {liveTimeLabel && onSelectTime && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-zinc-400 px-1">الوقت الحالي</p>
                  <button
                    type="button"
                    onClick={() => onSelectTime(liveTimeLabel)}
                    className="inline-flex items-center gap-2.5 px-5 py-3 min-h-[48px] rounded-2xl bg-white/10 hover:bg-white/16 border border-white/20 text-white active:scale-90 transition-transform cursor-pointer shadow-lg"
                  >
                    <Clock className="w-4 h-4 text-sky-300 shrink-0" />
                    <span className="font-mono tabular-nums font-bold text-base">
                      {liveTimeLabel}
                    </span>
                  </button>
                </div>
              )}

              {onSelectMood && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-zinc-400 px-1">شارات المزاج</p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {STORY_MOOD_STICKERS.map((mood) => (
                      <button
                        key={mood}
                        type="button"
                        onClick={() => onSelectMood(mood)}
                        className="inline-flex items-center px-4 py-2.5 min-h-[46px] rounded-2xl bg-white/10 hover:bg-white/16 border border-white/20 text-white text-sm font-bold active:scale-90 transition-transform cursor-pointer"
                      >
                        {mood}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : activePack?.id === 'chibi' ? (
            <div className="grid grid-cols-3 gap-3 pb-2">
              {activePack.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item)}
                  className="group flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] hover:border-fuchsia-400/35 active:scale-90 transition-all duration-150 cursor-pointer"
                >
                  <BishoSticker id={item.id} size={78} animated={true} />
                  <span className="text-[11px] font-semibold text-zinc-300 group-hover:text-white truncate max-w-full">
                    {item.labelAr}
                  </span>
                </button>
              ))}
            </div>
          ) : activePack?.id === 'pearl_emoji' ? (
            <div className="grid grid-cols-4 gap-2.5 pb-2">
              {activePack.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item)}
                  className="group flex flex-col items-center justify-center gap-1.5 py-2.5 px-1.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] hover:border-fuchsia-400/35 active:scale-90 transition-all duration-150 cursor-pointer"
                >
                  <BishoSticker id={item.id} size={56} animated={true} />
                  <span className="text-[10.5px] font-semibold text-zinc-300 group-hover:text-white truncate max-w-full">
                    {item.labelAr}
                  </span>
                </button>
              ))}
            </div>
          ) : activePack?.id === 'badges' ? (
            <div className="grid grid-cols-2 gap-3 pb-2">
              {activePack.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item)}
                  className="flex items-center justify-center min-h-[60px] p-2 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.07] hover:border-fuchsia-400/35 active:scale-90 transition-all duration-150 cursor-pointer overflow-hidden"
                >
                  <BishoSticker id={item.id} size={90} animated={true} />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  return createPortal(sheetNode, document.body);
};

export default BishoSticker;
