export const MAX_LEVEL = 24;

export interface LevelConfigEntry {
  level: number;
  minXp: number;
  nextLevelXp: number;
  titleAr: string;
  color: string;
  secondaryColor: string;
  badgeBg: string;
  textColor: string;
  textOnLight: string;
  borderColor: string;
  tintBg: string;
  glowShadow: string;
  ringGlowFilter: string;
  radialGlow: string;
}

interface RawLevelSpec {
  level: number;
  spanXp: number;
  titleAr: string;
  color: string;
  secondaryColor: string;
  textColor: string;
  textOnLight: string;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const RAW_LEVEL_SPECS: RawLevelSpec[] = [
  {
    level: 1,
    spanXp: 100,
    titleAr: 'عضو جديد',
    color: '#71717A',
    secondaryColor: '#52525B',
    textColor: '#FFFFFF',
    textOnLight: '#52525B',
  },
  {
    level: 2,
    spanXp: 120,
    titleAr: 'عضو مبتدئ',
    color: '#64748B',
    secondaryColor: '#475569',
    textColor: '#FFFFFF',
    textOnLight: '#475569',
  },
  {
    level: 3,
    spanXp: 140,
    titleAr: 'عضو نشط',
    color: '#38BDF8',
    secondaryColor: '#0284C7',
    textColor: '#061A26',
    textOnLight: '#0369A1',
  },
  {
    level: 4,
    spanXp: 160,
    titleAr: 'عضو متفاعل',
    color: '#0EA5E9',
    secondaryColor: '#0369A1',
    textColor: '#FFFFFF',
    textOnLight: '#0369A1',
  },
  {
    level: 5,
    spanXp: 180,
    titleAr: 'عضو منتظم',
    color: '#10B981',
    secondaryColor: '#059669',
    textColor: '#042318',
    textOnLight: '#047857',
  },
  {
    level: 6,
    spanXp: 200,
    titleAr: 'مشارك جيد',
    color: '#14B8A6',
    secondaryColor: '#0D9488',
    textColor: '#04221E',
    textOnLight: '#0F766E',
  },
  {
    level: 7,
    spanXp: 230,
    titleAr: 'مشارك نشط',
    color: '#84CC16',
    secondaryColor: '#65A30D',
    textColor: '#0F1F03',
    textOnLight: '#4D7C0F',
  },
  {
    level: 8,
    spanXp: 260,
    titleAr: 'مشارك مميز',
    color: '#22C55E',
    secondaryColor: '#16A34A',
    textColor: '#04210E',
    textOnLight: '#15803D',
  },
  {
    level: 9,
    spanXp: 290,
    titleAr: 'صانع محتوى',
    color: '#A855F7',
    secondaryColor: '#7E22CE',
    textColor: '#FFFFFF',
    textOnLight: '#7E22CE',
  },
  {
    level: 10,
    spanXp: 320,
    titleAr: 'متفاعل دائم',
    color: '#8B5CF6',
    secondaryColor: '#6D28D9',
    textColor: '#FFFFFF',
    textOnLight: '#6D28D9',
  },
  {
    level: 11,
    spanXp: 360,
    titleAr: 'عضو بارز',
    color: '#C026D3',
    secondaryColor: '#A21CAF',
    textColor: '#FFFFFF',
    textOnLight: '#A21CAF',
  },
  {
    level: 12,
    spanXp: 400,
    titleAr: 'عضو مؤثر',
    color: '#D946EF',
    secondaryColor: '#A21CAF',
    textColor: '#FFFFFF',
    textOnLight: '#A21CAF',
  },
  {
    level: 13,
    spanXp: 440,
    titleAr: 'عضو خبير',
    color: '#F59E0B',
    secondaryColor: '#D97706',
    textColor: '#181002',
    textOnLight: '#B45309',
  },
  {
    level: 14,
    spanXp: 480,
    titleAr: 'عضو متمرس',
    color: '#F97316',
    secondaryColor: '#EA580C',
    textColor: '#1B0B02',
    textOnLight: '#C2410C',
  },
  {
    level: 15,
    spanXp: 520,
    titleAr: 'عضو قدير',
    color: '#FB7185',
    secondaryColor: '#E11D48',
    textColor: '#26050B',
    textOnLight: '#BE123C',
  },
  {
    level: 16,
    spanXp: 560,
    titleAr: 'عضو معتمد',
    color: '#F43F5E',
    secondaryColor: '#BE123C',
    textColor: '#FFFFFF',
    textOnLight: '#BE123C',
  },
  {
    level: 17,
    spanXp: 600,
    titleAr: 'نخبة المجتمع',
    color: '#6366F1',
    secondaryColor: '#4338CA',
    textColor: '#FFFFFF',
    textOnLight: '#4338CA',
  },
  {
    level: 18,
    spanXp: 640,
    titleAr: 'عضو ريادي',
    color: '#3B82F6',
    secondaryColor: '#1D4ED8',
    textColor: '#FFFFFF',
    textOnLight: '#1D4ED8',
  },
  {
    level: 19,
    spanXp: 680,
    titleAr: 'عضو استثنائي',
    color: '#EC4899',
    secondaryColor: '#BE185D',
    textColor: '#FFFFFF',
    textOnLight: '#BE185D',
  },
  {
    level: 20,
    spanXp: 720,
    titleAr: 'عضو قيادي',
    color: '#E11D48',
    secondaryColor: '#9F1239',
    textColor: '#FFFFFF',
    textOnLight: '#9F1239',
  },
  {
    level: 21,
    spanXp: 760,
    titleAr: 'عضو مخضرم',
    color: '#FACC15',
    secondaryColor: '#EAB308',
    textColor: '#171202',
    textOnLight: '#A16207',
  },
  {
    level: 22,
    spanXp: 800,
    titleAr: 'عضو من الدرجة الأولى',
    color: '#EAB308',
    secondaryColor: '#CA8A04',
    textColor: '#171202',
    textOnLight: '#A16207',
  },
  {
    level: 23,
    spanXp: 840,
    titleAr: 'كبار الأعضاء',
    color: '#F59E0B',
    secondaryColor: '#B45309',
    textColor: '#181002',
    textOnLight: '#B45309',
  },
  {
    level: 24,
    spanXp: 0,
    titleAr: 'قمة المجتمع',
    color: '#FEF08A',
    secondaryColor: '#F59E0B',
    textColor: '#1A1302',
    textOnLight: '#92400E',
  },
];

const BUILT_LEVEL_CONFIG: Record<number, LevelConfigEntry> = {};

let runningXp = 0;
for (const spec of RAW_LEVEL_SPECS) {
  const minXp = runningXp;
  const nextLevelXp = spec.level >= MAX_LEVEL ? minXp : minXp + spec.spanXp;
  runningXp = nextLevelXp;

  const isMax = spec.level === MAX_LEVEL;
  const badgeBg = isMax
    ? `linear-gradient(135deg, ${spec.color} 0%, #FDE047 52%, ${spec.secondaryColor} 100%)`
    : `linear-gradient(135deg, ${spec.color} 0%, ${spec.secondaryColor} 100%)`;

  BUILT_LEVEL_CONFIG[spec.level] = {
    level: spec.level,
    minXp,
    nextLevelXp,
    titleAr: spec.titleAr,
    color: spec.color,
    secondaryColor: spec.secondaryColor,
    badgeBg,
    textColor: spec.textColor,
    textOnLight: spec.textOnLight,
    borderColor: isMax ? rgba('#F59E0B', 0.65) : rgba(spec.color, 0.45),
    tintBg: isMax ? rgba('#F59E0B', 0.14) : rgba(spec.color, 0.12),
    glowShadow: isMax
      ? `0 0 18px ${rgba(spec.color, 0.55)}, 0 2px 12px ${rgba('#F59E0B', 0.45)}`
      : `0 2px 12px ${rgba(spec.color, 0.36)}`,
    ringGlowFilter: isMax
      ? `drop-shadow(0 0 10px ${rgba('#F59E0B', 0.65)})`
      : `drop-shadow(0 0 8px ${rgba(spec.color, 0.55)})`,
    radialGlow: isMax
      ? `radial-gradient(circle at 50% 24%, ${rgba('#FEF08A', 0.24)} 0%, ${rgba('#F59E0B', 0.14)} 42%, transparent 74%)`
      : `radial-gradient(circle at 50% 24%, ${rgba(spec.color, 0.22)} 0%, ${rgba(spec.secondaryColor, 0.1)} 44%, transparent 74%)`,
  };
}

export const LEVEL_CONFIG: Record<number, LevelConfigEntry> = BUILT_LEVEL_CONFIG;

export const LEVEL_TIERS_LIST: LevelConfigEntry[] = Array.from(
  { length: MAX_LEVEL },
  (_, index) => LEVEL_CONFIG[index + 1]
);

export function clampLevel(level?: number | string | null): number {
  const num = Math.floor(Number(level) || 1);
  if (!Number.isFinite(num)) return 1;
  return Math.min(MAX_LEVEL, Math.max(1, num));
}

export function getLevelConfig(level?: number | string | null): LevelConfigEntry {
  return LEVEL_CONFIG[clampLevel(level)];
}

export function getRankTitle(level?: number | string | null): string {
  return getLevelConfig(level).titleAr;
}
