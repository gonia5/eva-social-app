import {
  BUILTIN_VRM_MODELS,
  CharacterPresetStyle,
  SilhouetteTheme,
  VrmModelPreset,
} from '../lib/characterStudio';

const VROID_STABLE_API =
  'https://api.github.com/repos/madjin/vrm-samples/contents/vroid/stable';
const VROID_BETA_API =
  'https://api.github.com/repos/madjin/vrm-samples/contents/vroid/beta';

export const VROID_PURE_CACHE_KEY = 'bisho_vroid_pure_v1';
const VROID_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const STALE_OSA_CACHE_KEYS = [
  'bisho_osa_classic_females_v1',
  'bisho_osa_classic_females_v2',
  'bisho_hidden_studio_avatars',
];

// Confirmed male / non-female files in madjin/vrm-samples excluded per user preference
const EXCLUDED_MALE_VRM_REGEX = /(^AvatarSample_C\.vrm$|_Male\.vrm$|\bMale\b)/i;

interface GitHubContentItem {
  name?: string;
  download_url?: string | null;
  type?: string;
}

interface CachedVroidDiscovery {
  fetchedAt: number;
  discovered: VrmModelPreset[];
}

interface SignatureBlueprint {
  id: string;
  name: string;
  tag: string;
  baseId: string;
  presetConfig: CharacterPresetStyle;
  silhouetteTheme: SilhouetteTheme;
  accentCss: string;
}

const KNOWN_VROID_FILE_META: Record<
  string,
  {
    id: string;
    name: string;
    tag: string;
    fallbackUrl?: string;
    accentCss: string;
    silhouetteTheme: SilhouetteTheme;
  }
> = {
  'AvatarSample_A.vrm': {
    id: 'sakura',
    name: 'ساكورا 3D',
    tag: 'فتاة أنمي • VRoid',
    fallbackUrl:
      'https://raw.githubusercontent.com/hirokazuniimoto/virtual-avatar-sdk/main/assets/avatars/AvatarSample_A.vrm',
    accentCss: 'linear-gradient(135deg, #EC4899 0%, #A855F7 100%)',
    silhouetteTheme: {
      hairHex: '#D87A9E',
      outfitHex: '#2B3147',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(236,72,153,0.42), rgba(168,85,247,0.22) 70%, rgba(18,22,36,0.45))',
    },
  },
  'AvatarSample_B.vrm': {
    id: 'luna',
    name: 'لونا 3D',
    tag: 'فتاة أنمي • VRoid',
    fallbackUrl:
      'https://raw.githubusercontent.com/hirokazuniimoto/virtual-avatar-sdk/main/assets/avatars/AvatarSample_B.vrm',
    accentCss: 'linear-gradient(135deg, #6366F1 0%, #8B5CF6 100%)',
    silhouetteTheme: {
      hairHex: '#6E79B8',
      outfitHex: '#242942',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(99,102,241,0.42), rgba(139,92,246,0.24) 70%, rgba(18,22,36,0.45))',
    },
  },
  'Sendagaya_Shino.vrm': {
    id: 'shino',
    name: 'شينو 3D',
    tag: 'أنمي ياباني • VRoid',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Sendagaya_Shino.vrm',
    accentCss: 'linear-gradient(135deg, #8B5CF6 0%, #EC4899 100%)',
    silhouetteTheme: {
      hairHex: '#8E6EB8',
      outfitHex: '#2C2640',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(139,92,246,0.4), rgba(236,72,153,0.2) 70%, rgba(18,22,36,0.45))',
    },
  },
  'Vita.vrm': {
    id: 'vita',
    name: 'فيتا 3D',
    tag: 'فتاة أنمي • VRoid',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Vita.vrm',
    accentCss: 'linear-gradient(135deg, #06B6D4 0%, #6366F1 100%)',
    silhouetteTheme: {
      hairHex: '#6CA2C9',
      outfitHex: '#223045',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(6,182,212,0.38), rgba(99,102,241,0.24) 70%, rgba(18,22,36,0.45))',
    },
  },
  'Sakurada_Fumiriya.vrm': {
    id: 'fumiriya',
    name: 'فوميريا 3D',
    tag: 'أنمي كلاسيكي • VRoid',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Sakurada_Fumiriya.vrm',
    accentCss: 'linear-gradient(135deg, #F43F5E 0%, #FB7185 100%)',
    silhouetteTheme: {
      hairHex: '#C96880',
      outfitHex: '#3B2532',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(244,63,94,0.4), rgba(251,113,133,0.2) 70%, rgba(18,22,36,0.45))',
    },
  },
  'Victoria_Rubin.vrm': {
    id: 'victoria',
    name: 'فيكتوريا 3D',
    tag: 'إطلالة أنمي • VRoid',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Victoria_Rubin.vrm',
    accentCss: 'linear-gradient(135deg, #BE123C 0%, #9333EA 100%)',
    silhouetteTheme: {
      hairHex: '#A63A5B',
      outfitHex: '#2A1D2B',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(190,18,60,0.4), rgba(147,51,234,0.22) 70%, rgba(18,22,36,0.45))',
    },
  },
  'Vivi.vrm': {
    id: 'vivi',
    name: 'فيفي 3D',
    tag: 'أسلوب عصري • VRoid',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Vivi.vrm',
    accentCss: 'linear-gradient(135deg, #10B981 0%, #0EA5E9 100%)',
    silhouetteTheme: {
      hairHex: '#57A691',
      outfitHex: '#1F3336',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(16,185,129,0.38), rgba(14,165,233,0.22) 70%, rgba(18,22,36,0.45))',
    },
  },
  'Darkness_Shibu.vrm': {
    id: 'darkness_shibu',
    name: 'شيبو الليلية 3D',
    tag: 'طابع غامض • VRoid',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Darkness_Shibu.vrm',
    accentCss: 'linear-gradient(135deg, #4338CA 0%, #1E1B4B 100%)',
    silhouetteTheme: {
      hairHex: '#3C3F5E',
      outfitHex: '#181A28',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(67,56,202,0.42), rgba(30,27,75,0.3) 70%, rgba(12,14,24,0.5))',
    },
  },
  'Sendagaya_Shibu.vrm': {
    id: 'sendagaya_shibu',
    name: 'شيبو النقية 3D',
    tag: 'أنمي كلاسيكي • VRoid',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Sendagaya_Shibu.vrm',
    accentCss: 'linear-gradient(135deg, #94A3B8 0%, #6366F1 100%)',
    silhouetteTheme: {
      hairHex: '#9AA8C4',
      outfitHex: '#2E344A',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(148,163,184,0.42), rgba(99,102,241,0.22) 70%, rgba(18,22,36,0.45))',
    },
  },
  'HairSample_Female.vrm': {
    id: 'orion_hair',
    name: 'أوريون 3D',
    tag: 'تصميم خاص • VRoid',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/HairSample_Female.vrm',
    accentCss: 'linear-gradient(135deg, #A855F7 0%, #3B82F6 100%)',
    silhouetteTheme: {
      hairHex: '#9378C9',
      outfitHex: '#282E47',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(168,85,247,0.4), rgba(59,130,246,0.22) 70%, rgba(18,22,36,0.45))',
    },
  },
};

const SIGNATURE_BLUEPRINTS: SignatureBlueprint[] = [
  {
    id: 'sig_mira_silver',
    name: 'ميرا — شتوية فضية',
    tag: 'نسخة مصممة • لونا',
    baseId: 'luna',
    presetConfig: {
      hairTint: '#A8B6C0',
      hairBlend: 0.85,
      eyeTint: '#3B6EC9',
      outfitTint: '#233559',
      expression: 'mysterious',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#A8B6C0',
      outfitHex: '#233559',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(168,182,192,0.45), rgba(59,110,201,0.25) 70%, rgba(18,24,42,0.5))',
    },
    accentCss: 'linear-gradient(135deg, #A8B6C0 0%, #233559 100%)',
  },
  {
    id: 'sig_yuki_sakura',
    name: 'يوكي — زهرة الكرز',
    tag: 'نسخة مصممة • ساكورا',
    baseId: 'sakura',
    presetConfig: {
      hairTint: '#907F9C',
      hairBlend: 0.72,
      eyeTint: '#A63455',
      outfitTint: '#ECEAF0',
      expression: 'smile',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#C59AB8',
      outfitHex: '#D8D4E2',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(236,72,153,0.35), rgba(144,127,156,0.26) 70%, rgba(30,24,44,0.42))',
    },
    accentCss: 'linear-gradient(135deg, #F472B6 0%, #907F9C 100%)',
  },
  {
    id: 'sig_aya_violet',
    name: 'آيا — ليل بنفسجي',
    tag: 'نسخة مصممة • شينو',
    baseId: 'shino',
    presetConfig: {
      hairTint: '#55425E',
      hairBlend: 0.82,
      eyeTint: '#7B52D1',
      outfitTint: '#1C1E26',
      expression: 'mysterious',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#6F5480',
      outfitHex: '#1C1E26',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(123,82,209,0.42), rgba(85,66,94,0.28) 70%, rgba(14,14,22,0.55))',
    },
    accentCss: 'linear-gradient(135deg, #7B52D1 0%, #55425E 100%)',
  },
  {
    id: 'sig_rin_gold',
    name: 'رين — كلاسيك ذهبي',
    tag: 'نسخة مصممة • أليشيا',
    baseId: 'alicia',
    presetConfig: {
      hairTint: '#B88B58',
      hairBlend: 0.78,
      eyeTint: '#B87A32',
      outfitTint: '#C5B097',
      expression: 'happy',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#C99E68',
      outfitHex: '#8E7D6A',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(245,158,11,0.38), rgba(197,176,151,0.25) 70%, rgba(36,28,22,0.45))',
    },
    accentCss: 'linear-gradient(135deg, #D99B4E 0%, #C5B097 100%)',
  },
  {
    id: 'sig_hana_emerald',
    name: 'هانا — زمرد هادئ',
    tag: 'نسخة مصممة • فيتا',
    baseId: 'vita',
    presetConfig: {
      hairTint: '#133D36',
      hairBlend: 0.82,
      eyeTint: '#268A66',
      outfitTint: '#466B5E',
      expression: 'calm',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#255E53',
      outfitHex: '#466B5E',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(38,138,102,0.42), rgba(19,61,54,0.3) 70%, rgba(12,26,24,0.5))',
    },
    accentCss: 'linear-gradient(135deg, #268A66 0%, #133D36 100%)',
  },
  {
    id: 'sig_nora_crimson',
    name: 'نورا — قرمزي ملكي',
    tag: 'نسخة مصممة • فيكتوريا',
    baseId: 'victoria',
    presetConfig: {
      hairTint: '#1D1E24',
      hairBlend: 0.85,
      eyeTint: '#A63455',
      outfitTint: '#6E2238',
      expression: 'mysterious',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#2C2E38',
      outfitHex: '#6E2238',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(166,52,85,0.44), rgba(110,34,56,0.28) 70%, rgba(20,12,18,0.52))',
    },
    accentCss: 'linear-gradient(135deg, #A63455 0%, #1D1E24 100%)',
  },
  {
    id: 'sig_sora_sky',
    name: 'سورا — أزرق سماوي',
    tag: 'نسخة مصممة • لونا',
    baseId: 'luna',
    presetConfig: {
      hairTint: '#6B8C9E',
      hairBlend: 0.8,
      eyeTint: '#3B6EC9',
      outfitTint: '#ECEAF0',
      expression: 'happy',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#6B8C9E',
      outfitHex: '#CFD4E3',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(59,110,201,0.4), rgba(107,140,158,0.26) 70%, rgba(20,28,44,0.44))',
    },
    accentCss: 'linear-gradient(135deg, #6B8C9E 0%, #3B6EC9 100%)',
  },
  {
    id: 'sig_miku_lavender',
    name: 'ميكو — لافندر ناعم',
    tag: 'نسخة مصممة • فوميريا',
    baseId: 'fumiriya',
    presetConfig: {
      hairTint: '#907F9C',
      hairBlend: 0.82,
      eyeTint: '#7B52D1',
      outfitTint: '#543A78',
      expression: 'smile',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#9C88AD',
      outfitHex: '#543A78',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(144,127,156,0.45), rgba(84,58,120,0.28) 70%, rgba(24,16,38,0.5))',
    },
    accentCss: 'linear-gradient(135deg, #907F9C 0%, #543A78 100%)',
  },
  {
    id: 'sig_elena_pearl',
    name: 'إيلينا — لؤلؤي نقي',
    tag: 'نسخة مصممة • شيبو',
    baseId: 'sendagaya_shibu',
    presetConfig: {
      hairTint: '#A7A49E',
      hairBlend: 0.78,
      eyeTint: '#8E9BAE',
      outfitTint: '#ECEAF0',
      expression: 'calm',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#B6B4AE',
      outfitHex: '#D9DCE8',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(236,234,240,0.42), rgba(142,155,174,0.28) 70%, rgba(28,32,46,0.42))',
    },
    accentCss: 'linear-gradient(135deg, #ECEAF0 0%, #8E9BAE 100%)',
  },
  {
    id: 'sig_kiara_chestnut',
    name: 'كيارا — كستنائي دافئ',
    tag: 'نسخة مصممة • فيفي',
    baseId: 'vivi',
    presetConfig: {
      hairTint: '#5B3427',
      hairBlend: 0.8,
      eyeTint: '#B87A32',
      outfitTint: '#6E2238',
      expression: 'smile',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#7A4736',
      outfitHex: '#6E2238',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(184,122,50,0.38), rgba(110,34,56,0.26) 70%, rgba(28,16,18,0.5))',
    },
    accentCss: 'linear-gradient(135deg, #8A4F3C 0%, #6E2238 100%)',
  },
  {
    id: 'sig_mei_olive',
    name: 'مي — غابة خضراء',
    tag: 'نسخة مصممة • ساكورا',
    baseId: 'sakura',
    presetConfig: {
      hairTint: '#7B9C52',
      hairBlend: 0.76,
      eyeTint: '#268A66',
      outfitTint: '#C5B097',
      expression: 'calm',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#7B9C52',
      outfitHex: '#9E8D78',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(123,156,82,0.42), rgba(38,138,102,0.24) 70%, rgba(24,32,20,0.46))',
    },
    accentCss: 'linear-gradient(135deg, #7B9C52 0%, #C5B097 100%)',
  },
  {
    id: 'sig_kaori_noir',
    name: 'كاوري — أناقة داكنة',
    tag: 'نسخة مصممة • شيبو',
    baseId: 'darkness_shibu',
    presetConfig: {
      hairTint: '#1D1E24',
      hairBlend: 0.88,
      eyeTint: '#8E9BAE',
      outfitTint: '#1C1E26',
      expression: 'mysterious',
      showHairRibbon: false,
    },
    silhouetteTheme: {
      hairHex: '#252730',
      outfitHex: '#15171E',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(142,155,174,0.34), rgba(29,30,36,0.35) 70%, rgba(8,9,14,0.6))',
    },
    accentCss: 'linear-gradient(135deg, #4B5563 0%, #111827 100%)',
  },
  {
    id: 'sig_suzune_amber',
    name: 'سوزوني — عسل دافئ',
    tag: 'نسخة مصممة • شينو',
    baseId: 'shino',
    presetConfig: {
      hairTint: '#B88B58',
      hairBlend: 0.8,
      eyeTint: '#B87A32',
      outfitTint: '#233559',
      expression: 'happy',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#B88B58',
      outfitHex: '#233559',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(184,139,88,0.42), rgba(35,53,89,0.28) 70%, rgba(18,22,36,0.48))',
    },
    accentCss: 'linear-gradient(135deg, #B88B58 0%, #233559 100%)',
  },
  {
    id: 'sig_rei_frost',
    name: 'ري — ضباب جليدي',
    tag: 'نسخة مصممة • فيتا',
    baseId: 'vita',
    presetConfig: {
      hairTint: '#A8B6C0',
      hairBlend: 0.84,
      eyeTint: '#8E9BAE',
      outfitTint: '#543A78',
      expression: 'calm',
      showHairRibbon: false,
    },
    silhouetteTheme: {
      hairHex: '#B2C0CA',
      outfitHex: '#543A78',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(168,182,192,0.44), rgba(84,58,120,0.28) 70%, rgba(20,18,34,0.48))',
    },
    accentCss: 'linear-gradient(135deg, #A8B6C0 0%, #543A78 100%)',
  },
  {
    id: 'sig_hinata_coral',
    name: 'هيناتا — شروق وردي',
    tag: 'نسخة مصممة • أليشيا',
    baseId: 'alicia',
    presetConfig: {
      hairTint: '#5B3427',
      hairBlend: 0.7,
      eyeTint: '#A63455',
      outfitTint: '#ECEAF0',
      expression: 'happy',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#784638',
      outfitHex: '#E0DCE8',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(212,122,106,0.42), rgba(166,52,85,0.24) 70%, rgba(32,20,26,0.45))',
    },
    accentCss: 'linear-gradient(135deg, #D47A6A 0%, #A63455 100%)',
  },
  {
    id: 'sig_yuna_mist',
    name: 'يونا — نسيم أزرق',
    tag: 'نسخة مصممة • فيكتوريا',
    baseId: 'victoria',
    presetConfig: {
      hairTint: '#6B8C9E',
      hairBlend: 0.78,
      eyeTint: '#3B6EC9',
      outfitTint: '#1C1E26',
      expression: 'smile',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#6B8C9E',
      outfitHex: '#1C1E26',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(107,140,158,0.42), rgba(59,110,201,0.24) 70%, rgba(16,20,32,0.5))',
    },
    accentCss: 'linear-gradient(135deg, #6B8C9E 0%, #1C1E26 100%)',
  },
  {
    id: 'sig_akari_plum',
    name: 'أكاري — ليل مخملي',
    tag: 'نسخة مصممة • فيفي',
    baseId: 'vivi',
    presetConfig: {
      hairTint: '#55425E',
      hairBlend: 0.84,
      eyeTint: '#7B52D1',
      outfitTint: '#6E2238',
      expression: 'mysterious',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#6D5578',
      outfitHex: '#6E2238',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(123,82,209,0.38), rgba(110,34,56,0.28) 70%, rgba(22,12,24,0.52))',
    },
    accentCss: 'linear-gradient(135deg, #55425E 0%, #6E2238 100%)',
  },
  {
    id: 'sig_chika_sage',
    name: 'تشيكا — مروج هادئة',
    tag: 'نسخة مصممة • فوميريا',
    baseId: 'fumiriya',
    presetConfig: {
      hairTint: '#7B9C52',
      hairBlend: 0.76,
      eyeTint: '#268A66',
      outfitTint: '#466B5E',
      expression: 'smile',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#7B9C52',
      outfitHex: '#466B5E',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(123,156,82,0.42), rgba(70,107,94,0.28) 70%, rgba(18,30,24,0.48))',
    },
    accentCss: 'linear-gradient(135deg, #7B9C52 0%, #466B5E 100%)',
  },
  {
    id: 'sig_haruka_pearl',
    name: 'هاروكا — سحر لؤلؤي',
    tag: 'نسخة مصممة • أوريون',
    baseId: 'orion_hair',
    presetConfig: {
      hairTint: '#A7A49E',
      hairBlend: 0.8,
      eyeTint: '#3B6EC9',
      outfitTint: '#233559',
      expression: 'happy',
      showHairRibbon: true,
    },
    silhouetteTheme: {
      hairHex: '#B6B4AE',
      outfitHex: '#233559',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(167,164,158,0.44), rgba(59,110,201,0.24) 70%, rgba(18,24,42,0.46))',
    },
    accentCss: 'linear-gradient(135deg, #A7A49E 0%, #233559 100%)',
  },
];

let memoryDiscoveredCache: VrmModelPreset[] | null = null;
let inflightDiscoveryPromise: Promise<VrmModelPreset[]> | null = null;

export function clearLegacyAvatarCaches(): void {
  try {
    for (const key of STALE_OSA_CACHE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {}
}

function readCachedVroidDiscovery(allowExpired = false): VrmModelPreset[] | null {
  if (memoryDiscoveredCache && memoryDiscoveredCache.length > 0 && !allowExpired) {
    return memoryDiscoveredCache;
  }
  try {
    const raw = localStorage.getItem(VROID_PURE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedVroidDiscovery;
    if (!parsed || !Array.isArray(parsed.discovered) || parsed.discovered.length === 0) {
      return null;
    }
    const age = Date.now() - (parsed.fetchedAt || 0);
    if (!allowExpired && age > VROID_CACHE_TTL_MS) {
      return null;
    }
    memoryDiscoveredCache = parsed.discovered;
    return parsed.discovered;
  } catch {
    return null;
  }
}

function writeCachedVroidDiscovery(discovered: VrmModelPreset[]): void {
  memoryDiscoveredCache = discovered;
  try {
    const payload: CachedVroidDiscovery = {
      fetchedAt: Date.now(),
      discovered,
    };
    localStorage.setItem(VROID_PURE_CACHE_KEY, JSON.stringify(payload));
  } catch {}
}

function convertGitHubFileToPreset(file: GitHubContentItem): VrmModelPreset | null {
  const fileName = String(file?.name || '').trim();
  const downloadUrl =
    typeof file?.download_url === 'string' ? file.download_url.trim() : '';
  if (!fileName || !fileName.toLowerCase().endsWith('.vrm') || !downloadUrl) {
    return null;
  }
  if (EXCLUDED_MALE_VRM_REGEX.test(fileName)) {
    return null;
  }

  const known = KNOWN_VROID_FILE_META[fileName];
  if (known) {
    return {
      id: known.id,
      name: known.name,
      tag: known.tag,
      modelUrl: downloadUrl,
      fallbackUrl: known.fallbackUrl,
      source: 'builtin',
      accentCss: known.accentCss,
      silhouetteTheme: known.silhouetteTheme,
    };
  }

  const cleanSlug = fileName
    .replace(/\.vrm$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_');
  const displayName = fileName.replace(/\.vrm$/i, '').replace(/_/g, ' ');
  return {
    id: `vroid_${cleanSlug}`,
    name: `${displayName} 3D`,
    tag: 'أنمي ياباني • VRoid',
    modelUrl: downloadUrl,
    source: 'builtin',
    accentCss: 'linear-gradient(135deg, #EC4899 0%, #6366F1 100%)',
    silhouetteTheme: {
      hairHex: '#9E8AC9',
      outfitHex: '#2B3147',
      glowCss:
        'radial-gradient(circle at 50% 30%, rgba(236,72,153,0.38), rgba(99,102,241,0.22) 70%, rgba(18,22,36,0.45))',
    },
  };
}

function buildCurated30AnimeList(discovered: VrmModelPreset[]): VrmModelPreset[] {
  const baseList: VrmModelPreset[] = [];
  const seenUrls = new Set<string>();
  const seenIds = new Set<string>();

  // Keep hardcoded official female VRoid bases first in guaranteed order, enriched by any fresh download_url
  for (const builtin of BUILTIN_VRM_MODELS) {
    const matchedDiscovered = discovered.find(
      (d) => d.id === builtin.id || d.modelUrl === builtin.modelUrl
    );
    const merged: VrmModelPreset = matchedDiscovered
      ? {
          ...builtin,
          ...matchedDiscovered,
          fallbackUrl: builtin.fallbackUrl || matchedDiscovered.fallbackUrl,
        }
      : builtin;
    if (!seenUrls.has(merged.modelUrl) && !seenIds.has(merged.id)) {
      seenUrls.add(merged.modelUrl);
      seenIds.add(merged.id);
      baseList.push(merged);
    }
  }

  // Append any extra newly-discovered female VRoid models from madjin/vrm-samples
  for (const extra of discovered) {
    if (seenUrls.has(extra.modelUrl) || seenIds.has(extra.id)) continue;
    seenUrls.add(extra.modelUrl);
    seenIds.add(extra.id);
    baseList.push(extra);
  }

  const baseById = new Map<string, VrmModelPreset>();
  for (const b of baseList) {
    baseById.set(b.id, b);
  }

  const remainingSlots = Math.max(0, 30 - baseList.length);
  const signatures: VrmModelPreset[] = [];
  for (const bp of SIGNATURE_BLUEPRINTS) {
    if (signatures.length >= remainingSlots) break;
    const base = baseById.get(bp.baseId) || baseList[0];
    if (!base) continue;
    signatures.push({
      id: bp.id,
      name: bp.name,
      tag: bp.tag,
      modelUrl: base.modelUrl,
      fallbackUrl: base.fallbackUrl,
      presetConfig: bp.presetConfig,
      silhouetteTheme: bp.silhouetteTheme,
      source: 'signature',
      accentCss: bp.accentCss,
    });
  }

  return [...baseList, ...signatures].slice(0, 30);
}

/**
 * Synchronous instant 30-character pure Japanese anime list (official VRoid bases + Signature editions).
 */
export function buildInitialPureAnimeCatalog(): VrmModelPreset[] {
  clearLegacyAvatarCaches();
  const cachedDiscovered = readCachedVroidDiscovery(true) || [];
  return buildCurated30AnimeList(cachedDiscovered);
}

/**
 * Queries GitHub Contents API for `madjin/vrm-samples/vroid/stable` and `vroid/beta`
 * (cached 24h in `bisho_vroid_pure_v1`), keeps female anime `.vrm` models only,
 * merges hardcoded fallbacks, and fills to exactly 30 distinct anime characters.
 */
export async function fetchPureVroidAnimeCatalog(): Promise<VrmModelPreset[]> {
  clearLegacyAvatarCaches();

  const cached = readCachedVroidDiscovery(false);
  if (cached) {
    return buildCurated30AnimeList(cached);
  }

  if (inflightDiscoveryPromise) {
    const res = await inflightDiscoveryPromise;
    return buildCurated30AnimeList(res);
  }

  inflightDiscoveryPromise = (async () => {
    try {
      const [stableRes, betaRes] = await Promise.allSettled([
        fetch(VROID_STABLE_API, { headers: { Accept: 'application/vnd.github.v3+json' } }),
        fetch(VROID_BETA_API, { headers: { Accept: 'application/vnd.github.v3+json' } }),
      ]);

      const rawItems: GitHubContentItem[] = [];
      for (const settled of [stableRes, betaRes]) {
        if (settled.status !== 'fulfilled' || !settled.value.ok) continue;
        const json = await settled.value.json();
        if (Array.isArray(json)) {
          rawItems.push(...(json as GitHubContentItem[]));
        }
      }

      const discovered: VrmModelPreset[] = [];
      const seenUrls = new Set<string>();
      for (const item of rawItems) {
        const preset = convertGitHubFileToPreset(item);
        if (!preset || seenUrls.has(preset.modelUrl)) continue;
        seenUrls.add(preset.modelUrl);
        discovered.push(preset);
      }

      if (discovered.length > 0) {
        writeCachedVroidDiscovery(discovered);
        return discovered;
      }

      return readCachedVroidDiscovery(true) || [];
    } catch {
      return readCachedVroidDiscovery(true) || [];
    } finally {
      inflightDiscoveryPromise = null;
    }
  })();

  const discovered = await inflightDiscoveryPromise;
  return buildCurated30AnimeList(discovered);
}
