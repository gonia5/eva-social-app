// OpenMoji Stickers Dataset & CDN Utilities
// Categorized collections of Unicode hex codes mapped to OpenMoji high-resolution CDN assets

export interface StickerCategory {
  id: string;
  name: string;
  icon: string;
  stickers: {
    hex: string;
    title: string;
  }[];
}

/**
 * Primary OpenMoji URL generator.
 * OpenMoji PNGs are hosted at 618x618 high-res via jsDelivr CDN from the official OpenMoji repository.
 * We also provide fallback handling for the requested format https://cdn.jsdelivr.net/npm/openmoji@latest/color/png/{HEX}.png
 */
export const getOpenMojiStickerUrl = (hex: string): string => {
  const code = hex.trim().toUpperCase();
  // Clean high-res 618x618 PNG
  return `https://cdn.jsdelivr.net/gh/hfg-gmuend/openmoji@master/color/618x618/${code}.png`;
};

/**
 * Vector SVG OpenMoji CDN URL (from official npm package)
 */
export const getOpenMojiSvgUrl = (hex: string): string => {
  const code = hex.trim().toUpperCase();
  return `https://cdn.jsdelivr.net/npm/openmoji@latest/color/svg/${code}.svg`;
};

/**
 * Fallback handler for any OpenMoji image on error
 */
export const handleOpenMojiImageError = (
  e: React.SyntheticEvent<HTMLImageElement, Event>,
  hexFallback?: string
) => {
  const img = e.currentTarget;
  if (!img) return;

  // If failed on npm png, fallback to github 618x618 png
  if (img.src.includes('color/png/')) {
    const extractedHex = hexFallback || img.src.split('/').pop()?.replace('.png', '');
    if (extractedHex) {
      img.src = `https://cdn.jsdelivr.net/gh/hfg-gmuend/openmoji@master/color/618x618/${extractedHex.toUpperCase()}.png`;
      return;
    }
  }

  // If failed on png, fallback to vector svg
  if (img.src.endsWith('.png')) {
    const extractedHex = hexFallback || img.src.split('/').pop()?.replace('.png', '');
    if (extractedHex) {
      img.src = `https://cdn.jsdelivr.net/npm/openmoji@latest/color/svg/${extractedHex.toUpperCase()}.svg`;
    }
  }
};

export const DEFAULT_QUICK_REACTION_HEXES: { hex: string; title: string }[] = [
  { hex: '2764', title: 'قلب أحمر كبير' },
  { hex: '1F602', title: 'دموع الفرح' },
  { hex: '1F525', title: 'نار وحماس' },
  { hex: '1F44D', title: 'إعجاب ممتاز' },
  { hex: '1F60D', title: 'عيون قلوب' },
  { hex: '1F44F', title: 'تصفيق حار' },
  { hex: '1F389', title: 'مفرقعات احتفال' },
  { hex: '1F97A', title: 'رجاء وعيون دامعة' },
  { hex: '1F923', title: 'يموت من الضحك' },
  { hex: '1FAF6', title: 'أيادي بشكل قلب' },
];

export const OPENMOJI_CATEGORIES: StickerCategory[] = [
  {
    id: 'expressions',
    name: 'تعبيرات ووجوه',
    icon: '😊',
    stickers: [
      { hex: '1F600', title: 'ابتسامة عريضة' },
      { hex: '1F603', title: 'ابتسامة سعيدة' },
      { hex: '1F604', title: 'فرحة بعيون مبتسمة' },
      { hex: '1F601', title: 'ابتسامة متألقة' },
      { hex: '1F606', title: 'ضحكة قوية' },
      { hex: '1F602', title: 'دموع الفرح' },
      { hex: '1F923', title: 'يموت من الضحك' },
      { hex: '1F60A', title: 'ابتسامة خجولة' },
      { hex: '1F607', title: 'ملاك بريء' },
      { hex: '1F970', title: 'وجه مع قلوب' },
      { hex: '1F60D', title: 'عيون قلوب' },
      { hex: '1F929', title: 'نجوم في العيون' },
      { hex: '1F618', title: 'قبلة طائرة' },
      { hex: '1F617', title: 'قبلة لطيفة' },
      { hex: '1F60B', title: 'لذيذ جداً' },
      { hex: '1F61B', title: 'إخراج اللسان' },
      { hex: '1F61C', title: 'غمزة ومرح' },
      { hex: '1F92A', title: 'جنون ومرح' },
      { hex: '1F917', title: 'عناق دافئ' },
      { hex: '1F92D', title: 'يد على الفم' },
      { hex: '1F92B', title: 'هدوء وصمت' },
      { hex: '1F914', title: 'تفكير عميق' },
      { hex: '1F910', title: 'فم مغلق بسحاب' },
      { hex: '1F928', title: 'حاجب مرفوع' },
      { hex: '1F610', title: 'محايد' },
      { hex: '1F60F', title: 'ابتسامة ماكرة' },
      { hex: '1F612', title: 'غير متأثر' },
      { hex: '1F644', title: 'تقليب العيون' },
      { hex: '1F62C', title: 'توتر وحرج' },
      { hex: '1F60C', title: 'ارتياح تام' },
      { hex: '1F634', title: 'نائم' },
      { hex: '1F637', title: 'كمامة طبية' },
      { hex: '1F975', title: 'حرارة وحر' },
      { hex: '1F976', title: 'برد متجمد' },
      { hex: '1F974', title: 'دوار ومترنح' },
      { hex: '1F92F', title: 'انفجار الدماغ' },
      { hex: '1F920', title: 'راعي البقر' },
      { hex: '1F973', title: 'احتفال وحفلة' },
      { hex: '1F60E', title: 'نظارة شمسية كول' },
      { hex: '1F913', title: 'عبقري بنظارة' },
      { hex: '1F9D0', title: 'فحص وتدقيق' },
      { hex: '1F633', title: 'احمرار وخجل' },
      { hex: '1F97A', title: 'رجاء وعيون دامعة' },
      { hex: '1F622', title: 'حزن ودموع' },
      { hex: '1F62D', title: 'بكاء شديد' },
      { hex: '1F631', title: 'صدمة ورعب' },
      { hex: '1F621', title: 'غضب شديد' },
      { hex: '1F92C', title: 'رموز غاضبة' },
      { hex: '1F47F', title: 'شيطان أحمر' },
      { hex: '1F480', title: 'جمجمة' },
      { hex: '1F4A9', title: 'شوكولاتة مرحة' },
      { hex: '1F47B', title: 'شبح ظريف' },
      { hex: '1F47D', title: 'فضائي' },
      { hex: '1F916', title: 'روبوت' },
    ],
  },
  {
    id: 'love',
    name: 'قلوب ومشاعر',
    icon: '❤️',
    stickers: [
      { hex: '2764', title: 'قلب أحمر كبير' },
      { hex: '1F9E1', title: 'قلب برتقالي' },
      { hex: '1F49B', title: 'قلب أصفر' },
      { hex: '1F49A', title: 'قلب أخضر' },
      { hex: '1F499', title: 'قلب أزرق' },
      { hex: '1F49C', title: 'قلب بنفسجي' },
      { hex: '1F90E', title: 'قلب بني' },
      { hex: '1F5A4', title: 'قلب أسود' },
      { hex: '1F90D', title: 'قلب أبيض نقي' },
      { hex: '1F494', title: 'قلب مكسور' },
      { hex: '2763', title: 'علامة تعجب قلب' },
      { hex: '1F495', title: 'قلبان متلازمان' },
      { hex: '1F49E', title: 'قلوب تدور' },
      { hex: '1F493', title: 'نبضات قلب' },
      { hex: '1F497', title: 'قلب يكبر' },
      { hex: '1F496', title: 'قلب متلألئ' },
      { hex: '1F498', title: 'قلب وسهم الحب' },
      { hex: '1F49D', title: 'قلب بشريطة هدية' },
      { hex: '1F49F', title: 'زخرفة قلب' },
      { hex: '1F48C', title: 'رسالة غرام' },
      { hex: '1F48B', title: 'طبعة قبلة' },
      { hex: '1FAF6', title: 'أيادي بشكل قلب' },
    ],
  },
  {
    id: 'hands',
    name: 'أيادٍ وإيماءات',
    icon: '👍',
    stickers: [
      { hex: '1F44D', title: 'إعجاب ممتاز' },
      { hex: '1F44E', title: 'لم يعجبني' },
      { hex: '1F44C', title: 'علامة حسناً OK' },
      { hex: '270C', title: 'علامة النصر والسلام' },
      { hex: '1F91E', title: 'أصابع متقاطعة أمنية' },
      { hex: '1F918', title: 'روك أند رول' },
      { hex: '1F919', title: 'اتصل بي' },
      { hex: '1F91A', title: 'كف يد مرفوع' },
      { hex: '270B', title: 'قف أو تحية' },
      { hex: '1F596', title: 'تحية سبوك' },
      { hex: '1F44B', title: 'تلويح باليد' },
      { hex: '1F91F', title: 'أحبك بلغة الإشارة' },
      { hex: '270D', title: 'يد تكتب' },
      { hex: '1F44F', title: 'تصفيق حار' },
      { hex: '1F64C', title: 'أيادي تحتفل' },
      { hex: '1F450', title: 'أيادي مفتوحة' },
      { hex: '1F932', title: 'دعاء وتضرع' },
      { hex: '1F91D', title: 'مصافحة واتفاق' },
      { hex: '1F64F', title: 'شكر وامتنان' },
      { hex: '1F4AA', title: 'قوة وعضلات' },
      { hex: '1F448', title: 'إشارة لليسار' },
      { hex: '1F449', title: 'إشارة لليمين' },
      { hex: '261D', title: 'إشارة للأعلى' },
      { hex: '1F440', title: 'عيون تترقب' },
    ],
  },
  {
    id: 'symbols',
    name: 'رموز واحتفال',
    icon: '🔥',
    stickers: [
      { hex: '1F525', title: 'نار وحماس' },
      { hex: '2728', title: 'بريق وتألق' },
      { hex: '1F4A5', title: 'فرقعة وانفجار' },
      { hex: '1F4AF', title: 'مئة بالمئة 100' },
      { hex: '1F389', title: 'مفرقعات احتفال' },
      { hex: '1F38A', title: 'كرة زينة' },
      { hex: '1F388', title: 'بالون ملون' },
      { hex: '1F31F', title: 'نجمة مضيئة' },
      { hex: '2B50', title: 'نجمة ذهبية' },
      { hex: '1F451', title: 'تاج الملوك' },
      { hex: '1F48E', title: 'جوهرة وألماس' },
      { hex: '1F680', title: 'صاروخ إلى القمة' },
      { hex: '1F3C6', title: 'كأس البطولة' },
      { hex: '1F3AF', title: 'إصابة الهدف مباشرة' },
      { hex: '1F4A1', title: 'فكرة ولمبة' },
      { hex: '1F4AC', title: 'فقاعة محادثة' },
      { hex: '1F308', title: 'قوس قزح' },
      { hex: '2600', title: 'شمس مشرقة' },
      { hex: '1F319', title: 'هلال وقمر' },
      { hex: '26A1', title: 'صاعقة وبرق' },
      { hex: '1F339', title: 'وردة جورية' },
      { hex: '1F381', title: 'هدية مفاجأة' },
      { hex: '1F382', title: 'كعكة عيد الميلاد' },
      { hex: '2615', title: 'كوب قهوة ساخن' },
    ],
  },
];
