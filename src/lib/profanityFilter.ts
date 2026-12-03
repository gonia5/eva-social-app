export const BAD_WORDS = [
  'كس',
  'نيك',
  'زب',
  'ايري',
  'بنيكك',
  'تنيكني',
  'بزاز',
  'فخذك',
  'بوسة',
  'شفايفك',
  'صدرك',
] as const;

export const FORBIDDEN_ARABIC_WORDS = BAD_WORDS;

export const MUTUAL_SAFETY_WARNING_MESSAGE =
  'هذا المستخدم يخالف الشروط والأحكام، يرجى توخي الحذر منه';

/**
 * Normalize text to defeat common Arabic/Latin obfuscation:
 * - Lowercases text
 * - Strips zero-width invisible characters
 * - Strips Arabic Tashkeel (diacritics) and Tatweel (ـ)
 * - Unifies similar Arabic letters (أ إ آ ٱ -> ا, ة -> ه, ى -> ي)
 * - Collapses 3+ consecutive repeated characters (e.g. كككسسس -> كس)
 */
export function normalizeText(text: string): string {
  if (!text || typeof text !== 'string') return '';
  return text
    .toLowerCase()
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/(.)\1{2,}/g, '$1');
}

export const normalizeArabicForProfanity = normalizeText;

function collapseRepeats(word: string): string {
  return word.replace(/(.)\1+/g, '$1');
}

function mergeSpacedSingleLetters(input: string): string {
  return input.replace(
    /(^|\s)([\u0621-\u064Aa-z])(?:\s+([\u0621-\u064Aa-z]))+(?=\s|$)/g,
    (match) => ` ${match.replace(/\s+/g, '')} `
  );
}

const NORMALIZED_BAD_WORDS = BAD_WORDS.map((word) => {
  const clean = normalizeText(word).replace(/[^\u0621-\u064Aa-z0-9]/g, '');
  return {
    clean,
    collapsed: collapseRepeats(clean),
  };
});

/**
 * Smart anti-bypass profanity detector:
 * - Catches symbols/dots/dashes/underscores inside words (ك...س, ك-س, ك_س, ك*س)
 * - Catches spaced-out letters (ك س, ك   س, ن ي ك)
 * - Catches stretched/repeated letters (كـس, كُـسّ, كككسسس, ككسس)
 * - Uses strict token boundaries so normal words like "مكسور" or "عكس" are never blocked
 */
export function containsProfanity(rawText: string): boolean {
  if (!rawText || typeof rawText !== 'string') return false;

  const base = normalizeText(rawText);
  if (!base.trim()) return false;

  // 1) Strip non-word symbols inside tokens while preserving spaces (ك...س, ك-س, ك_س -> كس)
  const withoutSymbols = base.replace(/[^\u0621-\u064Aa-z0-9\s]/g, '');
  const wordsWithoutSymbols = withoutSymbols.split(/\s+/).filter(Boolean);

  // 2) Also strip digits tucked between letters (e.g. ك1س -> كس)
  const lettersOnly = base.replace(/[^\u0621-\u064Aa-z\s]/g, '');
  const wordsLettersOnly = lettersOnly.split(/\s+/).filter(Boolean);

  // 3) Replace symbols with spaces so punctuation glued to words splits cleanly (مرحبا,كس -> ["مرحبا", "كس"])
  const symbolsAsSpace = base.replace(/[^\u0621-\u064Aa-z0-9\s]/g, ' ');
  const wordsSplitBySymbols = symbolsAsSpace.split(/\s+/).filter(Boolean);

  // 4) Merge spaced single letters across both representations (ك س -> كس, ك. س -> كس)
  const mergedFromNoSymbols = mergeSpacedSingleLetters(withoutSymbols)
    .split(/\s+/)
    .filter(Boolean);
  const mergedFromSplit = mergeSpacedSingleLetters(symbolsAsSpace)
    .split(/\s+/)
    .filter(Boolean);

  const exactCandidates = new Set<string>([
    ...wordsWithoutSymbols,
    ...wordsLettersOnly,
    ...wordsSplitBySymbols,
    ...mergedFromNoSymbols,
    ...mergedFromSplit,
  ]);

  const collapsedCandidates = new Set<string>();
  for (const token of exactCandidates) {
    collapsedCandidates.add(collapseRepeats(token));
  }

  return NORMALIZED_BAD_WORDS.some(
    ({ clean, collapsed }) =>
      exactCandidates.has(clean) || collapsedCandidates.has(collapsed)
  );
}

export const containsForbiddenProfanity = containsProfanity;

// Check if a database error from Supabase was raised by the PROFANITY_DETECTED trigger
export function isProfanityError(error: any): boolean {
  if (!error) return false;
  const combined = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`;
  return combined.includes('PROFANITY_DETECTED');
}
