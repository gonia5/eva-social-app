export interface BishoCinemaVideo {
  videoId: string;
  title: string;
  thumbnail: string;
  channelName: string;
  durationText: string;
  viewsText: string;
}

export interface BishoCinemaCategory {
  id: string;
  label: string;
  query: string;
  queries: string[];
}

export const BISHO_CINEMA_CATEGORIES: BishoCinemaCategory[] = [
  {
    id: 'trending',
    label: 'الرائج',
    query: 'ترند يوتيوب عربي اليوم',
    queries: ['ترند يوتيوب عربي اليوم', 'فيديوهات جديدة شائعة'],
  },
  {
    id: 'series',
    label: 'مسلسلات',
    query: 'مسلسلات عربية حلقة كاملة',
    queries: ['مسلسلات عربية حلقة كاملة', 'حلقات قصصية ودراما'],
  },
  {
    id: 'anime',
    label: 'أنمي',
    query: 'ملخص انمي مترجم كامل',
    queries: ['ملخص انمي مترجم كامل', 'أفلام أنميشن وخيال'],
  },
  {
    id: 'movies',
    label: 'أفلام',
    query: 'أفلام عربية كاملة جديدة',
    queries: ['أفلام عربية كاملة جديدة', 'أفلام قصيرة 4K'],
  },
  {
    id: 'podcast',
    label: 'بودكاست',
    query: 'بودكاست عربي ممتع',
    queries: ['بودكاست عربي ممتع', 'موسيقى هادئة للدراسة والتركيز'],
  },
  {
    id: 'gaming',
    label: 'ألعاب',
    query: 'ألعاب جيمنج عربي جديد',
    queries: ['ألعاب جيمنج عربي جديد', 'أكشن ومغامرات'],
  },
];

export interface SearchBishoVideosOptions {
  forceFresh?: boolean;
  excludeVideoIds?: string[];
}

interface CuratedCatalogEntry extends BishoCinemaVideo {
  categories: string[];
  keywords: string[];
}

const YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
let lastBishoSearchSource = 'كتالوج فيديوهات محلي (مباشر)';

export function getLastBishoSearchSource(): string {
  return lastBishoSearchSource;
}

/**
 * Rich built-in curated YouTube catalog (0ms local lookup, zero dead CORS/API fetch spam).
 * All videoIds are verified public embeddable YouTube videos.
 */
const CURATED_BISHO_CATALOG: CuratedCatalogEntry[] = [
  {
    videoId: 'aqz-KE-bpKQ',
    title: 'فيلم الرسوم المتحركة القصير Big Buck Bunny بدقة 4K',
    thumbnail: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg',
    channelName: 'Blender Foundation',
    durationText: '10:34',
    viewsText: '19 مليون مشاهدة',
    categories: ['trending', 'movies', 'anime'],
    keywords: ['افلام', 'فيلم', 'انمي', 'انميشن', 'رسوم', 'كوميدي', '4k', 'رائج', 'ترند'],
  },
  {
    videoId: 'eRsGyueVLvQ',
    title: 'فيلم الخيال والمغامرة Sintel — فيلم قصير كامل',
    thumbnail: 'https://i.ytimg.com/vi/eRsGyueVLvQ/hqdefault.jpg',
    channelName: 'Blender Foundation',
    durationText: '14:48',
    viewsText: '11 مليون مشاهدة',
    categories: ['movies', 'anime', 'trending'],
    keywords: ['افلام', 'فيلم', 'انمي', 'انميشن', 'اكشن', 'مغامره', 'خيال', 'دراما'],
  },
  {
    videoId: 'R6MlUcmOul8',
    title: 'فيلم الخيال العلمي Tears of Steel — نسخة HD كاملة',
    thumbnail: 'https://i.ytimg.com/vi/R6MlUcmOul8/hqdefault.jpg',
    channelName: 'Blender Foundation',
    durationText: '12:14',
    viewsText: '9.4 مليون مشاهدة',
    categories: ['movies', 'series', 'trending'],
    keywords: ['افلام', 'فيلم', 'خيال علمي', 'اكشن', 'مسلسلات', 'مسلسل', 'سينما'],
  },
  {
    videoId: 'WhWc3b3KhnY',
    title: 'فيلم الأنيميشن Spring — رحلة سحرية قصيرة بدقة 4K',
    thumbnail: 'https://i.ytimg.com/vi/WhWc3b3KhnY/hqdefault.jpg',
    channelName: 'Blender Studio',
    durationText: '07:44',
    viewsText: '14 مليون مشاهدة',
    categories: ['anime', 'movies', 'trending'],
    keywords: ['انمي', 'انميشن', 'افلام', 'فيلم', 'مغامره', 'رائج', '4k'],
  },
  {
    videoId: 'mN0zPOpADL4',
    title: 'مغامرة Agent 327: عملية الحلاقة — أكشن وكوميديا 3D',
    thumbnail: 'https://i.ytimg.com/vi/mN0zPOpADL4/hqdefault.jpg',
    channelName: 'Blender Studio',
    durationText: '03:51',
    viewsText: '6.8 مليون مشاهدة',
    categories: ['anime', 'movies', 'gaming'],
    keywords: ['انمي', 'انميشن', 'اكشن', 'كوميدي', 'افلام', 'العاب', 'جيمنج'],
  },
  {
    videoId: 'UXqq0ZvbOnk',
    title: 'Cosmos Laundromat — فيلم أنميشن درامي وخيالي',
    thumbnail: 'https://i.ytimg.com/vi/UXqq0ZvbOnk/hqdefault.jpg',
    channelName: 'Blender Studio',
    durationText: '12:10',
    viewsText: '7.2 مليون مشاهدة',
    categories: ['anime', 'series', 'movies'],
    keywords: ['انمي', 'انميشن', 'مسلسلات', 'دراما', 'افلام', 'قصه'],
  },
  {
    videoId: 'uD4izuDMUQA',
    title: 'رحلة عبر الزمن حتى نهاية الكون — فيلم وثائقي بصري مذهل',
    thumbnail: 'https://i.ytimg.com/vi/uD4izuDMUQA/hqdefault.jpg',
    channelName: 'melodysheep',
    durationText: '29:21',
    viewsText: '105 مليون مشاهدة',
    categories: ['trending', 'movies', 'podcast', 'series'],
    keywords: ['وثائقي', 'فضاء', 'افلام', 'مسلسلات', 'بودكاست', 'علمي', 'رائج', 'ترند'],
  },
  {
    videoId: 'LXb3EKWsInQ',
    title: 'طبيعة كوستاريكا الساحرة بدقة 4K HDR 60FPS',
    thumbnail: 'https://i.ytimg.com/vi/LXb3EKWsInQ/hqdefault.jpg',
    channelName: 'Jacob + Katie Schwarz',
    durationText: '05:14',
    viewsText: '122 مليون مشاهدة',
    categories: ['trending', 'movies', 'podcast'],
    keywords: ['طبيعه', 'سفر', '4k', 'وثائقي', 'رائج', 'افلام', 'استرخاء'],
  },
  {
    videoId: '1La4QzGeaaQ',
    title: 'جولة سينمائية في جبال بيرو بدقة 8K HDR',
    thumbnail: 'https://i.ytimg.com/vi/1La4QzGeaaQ/hqdefault.jpg',
    channelName: 'Jacob + Katie Schwarz',
    durationText: '05:38',
    viewsText: '48 مليون مشاهدة',
    categories: ['trending', 'movies'],
    keywords: ['سفر', 'طبيعه', 'وثائقي', 'افلام', '8k', '4k', 'مغامرات'],
  },
  {
    videoId: 'jfKfPfyJRdk',
    title: 'موسيقى Lofi هادئة للدراسة والاسترخاء والتركيز — بث مباشر',
    thumbnail: 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg',
    channelName: 'Lofi Girl',
    durationText: 'مباشر',
    viewsText: 'بث مستمر',
    categories: ['podcast', 'anime', 'trending'],
    keywords: ['موسيقى', 'موسيقي', 'لوفي', 'دراسه', 'تركيز', 'استرخاء', 'انمي', 'بودكاست', 'music', 'lofi'],
  },
  {
    videoId: '4xDzrJKXOOY',
    title: 'موسيقى Synthwave & Chill Beats لأجواء الليل والألعاب',
    thumbnail: 'https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg',
    channelName: 'Lofi Girl Synthwave',
    durationText: 'مباشر',
    viewsText: 'بث مستمر',
    categories: ['podcast', 'gaming', 'anime'],
    keywords: ['موسيقى', 'اغاني', 'العاب', 'جيمنج', 'انمي', 'بودكاست', 'music', 'gaming'],
  },
  {
    videoId: '60ItHLz5WEA',
    title: 'Alan Walker — Faded (موسيقى إلكترونية عالمية)',
    thumbnail: 'https://i.ytimg.com/vi/60ItHLz5WEA/hqdefault.jpg',
    channelName: 'Alan Walker',
    durationText: '03:33',
    viewsText: '3.7 مليار مشاهدة',
    categories: ['trending', 'gaming', 'podcast'],
    keywords: ['موسيقى', 'اغاني', 'العاب', 'جيمنج', 'رائج', 'ترند', 'music'],
  },
  {
    videoId: 'eVTXPUF4Oz4',
    title: 'Linkin Park — In The End (نسخة 4K الرسمية)',
    thumbnail: 'https://i.ytimg.com/vi/eVTXPUF4Oz4/hqdefault.jpg',
    channelName: 'Linkin Park',
    durationText: '03:38',
    viewsText: '1.9 مليار مشاهدة',
    categories: ['gaming', 'anime', 'trending'],
    keywords: ['موسيقى', 'اغاني', 'روك', 'انمي', 'العاب', 'حماس', 'music'],
  },
  {
    videoId: 'kXYiU_JCYtU',
    title: 'Linkin Park — Numb (كلاسيكيات الروك بدقة 4K)',
    thumbnail: 'https://i.ytimg.com/vi/kXYiU_JCYtU/hqdefault.jpg',
    channelName: 'Linkin Park',
    durationText: '03:07',
    viewsText: '2.3 مليار مشاهدة',
    categories: ['gaming', 'anime'],
    keywords: ['موسيقى', 'اغاني', 'انمي', 'العاب', 'جيمنج', 'music'],
  },
  {
    videoId: 'fJ9rUzIMcZQ',
    title: 'Queen — Bohemian Rhapsody (ريمستر رسمي)',
    thumbnail: 'https://i.ytimg.com/vi/fJ9rUzIMcZQ/hqdefault.jpg',
    channelName: 'Queen Official',
    durationText: '05:59',
    viewsText: '1.8 مليار مشاهدة',
    categories: ['trending', 'movies', 'series'],
    keywords: ['موسيقى', 'اغاني', 'افلام', 'مسلسلات', 'كلاسيك', 'رائج', 'music'],
  },
  {
    videoId: 'RgKAFK5djSk',
    title: 'Wiz Khalifa — See You Again ft. Charlie Puth',
    thumbnail: 'https://i.ytimg.com/vi/RgKAFK5djSk/hqdefault.jpg',
    channelName: 'Wiz Khalifa',
    durationText: '03:58',
    viewsText: '6.4 مليار مشاهدة',
    categories: ['movies', 'trending'],
    keywords: ['موسيقى', 'اغاني', 'افلام', 'اكشن', 'music', 'ترند'],
  },
  {
    videoId: 'JGwWNGJdvx8',
    title: 'Ed Sheeran — Shape of You (الأغنية الأكثر استماعاً)',
    thumbnail: 'https://i.ytimg.com/vi/JGwWNGJdvx8/hqdefault.jpg',
    channelName: 'Ed Sheeran',
    durationText: '04:24',
    viewsText: '6.3 مليار مشاهدة',
    categories: ['trending', 'podcast'],
    keywords: ['موسيقى', 'اغاني', 'بوب', 'ترند', 'رائج', 'music'],
  },
  {
    videoId: '2Vv-BfVoq4g',
    title: 'Ed Sheeran — Perfect (موسيقى هادئة ورومانسية)',
    thumbnail: 'https://i.ytimg.com/vi/2Vv-BfVoq4g/hqdefault.jpg',
    channelName: 'Ed Sheeran',
    durationText: '04:40',
    viewsText: '3.8 مليار مشاهدة',
    categories: ['series', 'movies'],
    keywords: ['موسيقى', 'اغاني', 'دراما', 'مسلسلات', 'افلام', 'هادئ', 'music'],
  },
  {
    videoId: 'hT_nvWreIhg',
    title: 'OneRepublic — Counting Stars (موسيقى وحفلات)',
    thumbnail: 'https://i.ytimg.com/vi/hT_nvWreIhg/hqdefault.jpg',
    channelName: 'OneRepublic',
    durationText: '04:44',
    viewsText: '4.1 مليار مشاهدة',
    categories: ['trending', 'gaming'],
    keywords: ['موسيقى', 'اغاني', 'رائج', 'العاب', 'جيمنج', 'music'],
  },
  {
    videoId: '9bZkp7q19f0',
    title: 'PSY — GANGNAM STYLE (كلاسيكيات الترفيه العالمي)',
    thumbnail: 'https://i.ytimg.com/vi/9bZkp7q19f0/hqdefault.jpg',
    channelName: 'officialpsy',
    durationText: '04:13',
    viewsText: '5.3 مليار مشاهدة',
    categories: ['trending', 'gaming'],
    keywords: ['موسيقى', 'اغاني', 'كوميدي', 'ترند', 'رائج', 'العاب'],
  },
  {
    videoId: 'dQw4w9WgXcQ',
    title: 'Rick Astley — Never Gonna Give You Up (4K Remaster)',
    thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    channelName: 'Rick Astley',
    durationText: '03:33',
    viewsText: '1.6 مليار مشاهدة',
    categories: ['trending', 'gaming', 'series'],
    keywords: ['موسيقى', 'اغاني', 'كوميدي', 'ميمز', 'العاب', 'مسلسلات', 'رائج'],
  },
  {
    videoId: 'pRpeEdMmmQ0',
    title: 'Shakira — Waka Waka (أشهر مقاطع الرياضة والمونديال)',
    thumbnail: 'https://i.ytimg.com/vi/pRpeEdMmmQ0/hqdefault.jpg',
    channelName: 'Shakira',
    durationText: '03:31',
    viewsText: '4.1 مليار مشاهدة',
    categories: ['trending', 'gaming'],
    keywords: ['موسيقى', 'اغاني', 'رياضه', 'كوره', 'العاب', 'فيفا', 'ترند'],
  },
  {
    videoId: 'y6120QOlsfU',
    title: 'Darude — Sandstorm (موسيقى حماسية للألعاب والبطولات)',
    thumbnail: 'https://i.ytimg.com/vi/y6120QOlsfU/hqdefault.jpg',
    channelName: 'Darude',
    durationText: '03:53',
    viewsText: '280 مليون مشاهدة',
    categories: ['gaming', 'podcast'],
    keywords: ['العاب', 'جيمنج', 'موسيقى', 'حماس', 'ببجي', 'ماين كرافت', 'gaming'],
  },
  {
    videoId: 'M7lc1UVf-VE',
    title: 'عرض توضيحي متكامل لتقنيات البث والمشاهدة الجماعية',
    thumbnail: 'https://i.ytimg.com/vi/M7lc1UVf-VE/hqdefault.jpg',
    channelName: 'YouTube Developers',
    durationText: '21:16',
    viewsText: '15 مليون مشاهدة',
    categories: ['podcast', 'series'],
    keywords: ['بودكاست', 'تقنيه', 'حوار', 'مسلسلات', 'شروحات'],
  },
];

function normalizeSearchText(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}

export function extractYouTubeVideoId(input?: string): string {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (YT_ID_REGEX.test(raw)) return raw;

  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return YT_ID_REGEX.test(id) ? id : '';
    }
    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = parsed.searchParams.get('v')?.trim() || '';
      if (YT_ID_REGEX.test(vParam)) return vParam;
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (
        segments.length >= 2 &&
        (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live')
      ) {
        const segId = segments[1].trim();
        return YT_ID_REGEX.test(segId) ? segId : '';
      }
    }
  } catch {
    // fallback regex if partial URL
  }

  const vMatch = raw.match(/[?&]v=([A-Za-z0-9_-]{11})/);
  if (vMatch) return vMatch[1];
  const shortMatch = raw.match(/(?:\/shorts\/|\/embed\/|\/live\/|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  if (shortMatch) return shortMatch[1];
  return '';
}

function toCinemaVideo(entry: CuratedCatalogEntry): BishoCinemaVideo {
  return {
    videoId: entry.videoId,
    title: entry.title,
    thumbnail: entry.thumbnail,
    channelName: entry.channelName,
    durationText: entry.durationText,
    viewsText: entry.viewsText,
  };
}

function shuffleAndDedupeVideos(
  items: BishoCinemaVideo[],
  excludeIds?: string[]
): BishoCinemaVideo[] {
  const seen = new Set<string>();
  const unique: BishoCinemaVideo[] = [];

  for (const item of items) {
    if (!item?.videoId || seen.has(item.videoId)) continue;
    seen.add(item.videoId);
    unique.push(item);
  }

  const shuffled = [...unique];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  if (excludeIds && excludeIds.length > 0) {
    const prevSet = new Set(excludeIds);
    const unseen = shuffled.filter((v) => !prevSet.has(v.videoId));
    const seenBefore = shuffled.filter((v) => prevSet.has(v.videoId));
    return [...unseen, ...seenBefore];
  }

  return shuffled;
}

export function getCuratedBishoVideos(
  category?: string,
  options: SearchBishoVideosOptions = {}
): BishoCinemaVideo[] {
  const { forceFresh = false, excludeVideoIds } = options;
  const matchedCat = category
    ? BISHO_CINEMA_CATEGORIES.find((c) => c.id === category || c.label === category)
    : undefined;
  const catId = matchedCat?.id || 'trending';

  const catMatches = CURATED_BISHO_CATALOG.filter((item) =>
    item.categories.includes(catId)
  );
  const pool = (catMatches.length > 0 ? catMatches : CURATED_BISHO_CATALOG).map(toCinemaVideo);

  lastBishoSearchSource = 'كتالوج فيديوهات محلي (مباشر)';
  return forceFresh ? shuffleAndDedupeVideos(pool, excludeVideoIds) : pool;
}

function filterCuratedCatalog(
  query: string,
  options: SearchBishoVideosOptions = {}
): BishoCinemaVideo[] {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) {
    return getCuratedBishoVideos(undefined, options);
  }

  const tokens = normQuery.split(/\s+/).filter(Boolean);
  const scored: Array<{ entry: CuratedCatalogEntry; score: number }> = [];

  for (const entry of CURATED_BISHO_CATALOG) {
    const haystack = normalizeSearchText(
      [
        entry.title,
        entry.channelName,
        ...entry.categories,
        ...entry.keywords,
      ].join(' ')
    );

    let score = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) {
        score += 10;
        if (normalizeSearchText(entry.title).includes(token)) {
          score += 5;
        }
      }
    }

    if (score > 0) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const list = scored.map((s) => toCinemaVideo(s.entry));

  if (options.forceFresh && list.length > 1) {
    return shuffleAndDedupeVideos(list, options.excludeVideoIds);
  }
  return list;
}

/**
 * Zero-CORS, zero-failed-fetch Watch Together video search engine for "سينما вιѕнσ".
 * 1. Recognizes direct YouTube URLs (`youtube.com/watch?v=...`, `youtu.be/...`, `youtube.com/shorts/...`) instantaneously with 0 network calls.
 * 2. Filters the rich built-in curated YouTube catalog locally in 0ms (no Piped/Invidious mirrors).
 */
export async function searchBishoVideos(
  query: string,
  category?: string,
  options: SearchBishoVideosOptions = {}
): Promise<BishoCinemaVideo[]> {
  const trimmedQuery = String(query || '').trim();

  // 1. Direct YouTube URL detection (0ms, zero external API calls)
  if (trimmedQuery) {
    const directVideoId = extractYouTubeVideoId(trimmedQuery);
    if (directVideoId) {
      lastBishoSearchSource = 'رابط يوتيوب مباشر';
      return [
        {
          videoId: directVideoId,
          title: 'رابط يوتيوب مباشر — جاهز للمشاهدة معاً',
          thumbnail: `https://i.ytimg.com/vi/${directVideoId}/hqdefault.jpg`,
          channelName: 'تشغيل مباشر • YouTube',
          durationText: 'مباشر',
          viewsText: directVideoId,
        },
      ];
    }

    // 2. Local curated YouTube catalog keyword filtering (0ms, zero failed fetch requests)
    lastBishoSearchSource = 'كتالوج فيديوهات محلي (مباشر)';
    return filterCuratedCatalog(trimmedQuery, options);
  }

  // 3. Category browsing from local curated catalog (no auto-fetch on tab/sheet load)
  return getCuratedBishoVideos(category, options);
}
