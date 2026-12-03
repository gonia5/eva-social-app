import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Plus, Search, Sticker, Volume2, X } from 'lucide-react';
import {
  OPENMOJI_CATEGORIES,
  getOpenMojiStickerUrl,
  handleOpenMojiImageError,
} from '../data/openMojiStickers';
import { AnimatedSheet } from './MotionPrimitives';

export interface ChatSoundSticker {
  id: string;
  url: string;
  title: string;
}

export interface ChatStickerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  soundStickers: ChatSoundSticker[];
  isUploadingVideoSticker: boolean;
  videoStickerInputRef: React.RefObject<HTMLInputElement | null>;
  onUploadSoundSticker: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSendSticker: (hex: string) => void;
  onSendVideoSticker: (videoUrl: string) => void;
}


const QUICK_REACTIONS: { emoji: string; hex: string; title: string }[] = [
  { emoji: '❤️', hex: '2764', title: 'قلب أحمر' },
  { emoji: '😂', hex: '1F602', title: 'دموع الفرح' },
  { emoji: '🔥', hex: '1F525', title: 'نار وحماس' },
  { emoji: '👍', hex: '1F44D', title: 'إعجاب' },
  { emoji: '😍', hex: '1F60D', title: 'عيون قلوب' },
  { emoji: '👏', hex: '1F44F', title: 'تصفيق' },
];

export const ChatStickerSheet: React.FC<ChatStickerSheetProps> = ({
  isOpen,
  onClose,
  soundStickers,
  isUploadingVideoSticker,
  videoStickerInputRef,
  onUploadSoundSticker,
  onSendSticker,
  onSendVideoSticker,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('sound_stickers');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dragOffset, setDragOffset] = useState<number>(0);
  const touchStartYRef = useRef<number | null>(null);

  useEffect(() => {
    setDragOffset(0);
  }, [isOpen]);

  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    touchStartYRef.current = e.touches[0].clientY;
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null) return;
    const deltaY = e.touches[0].clientY - touchStartYRef.current;
    if (deltaY > 0) {
      setDragOffset(deltaY);
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    if (dragOffset > 75) {
      onClose();
    } else {
      setDragOffset(0);
    }
    touchStartYRef.current = null;
  }, [dragOffset, onClose]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const currentCategory = useMemo(() => {
    return (
      OPENMOJI_CATEGORIES.find((c) => c.id === selectedCategory) ||
      OPENMOJI_CATEGORIES[0]
    );
  }, [selectedCategory]);

  const displayedStickers = useMemo(() => {
    if (!normalizedQuery) {
      return currentCategory.stickers;
    }
    const allStickers = OPENMOJI_CATEGORIES.flatMap((c) => c.stickers);
    return allStickers.filter(
      (s) =>
        s.title.toLowerCase().includes(normalizedQuery) ||
        s.hex.toLowerCase().includes(normalizedQuery)
    );
  }, [currentCategory, normalizedQuery]);

  const matchedSoundStickers = useMemo(() => {
    if (!normalizedQuery) return soundStickers;
    return soundStickers.filter((s) =>
      s.title.toLowerCase().includes(normalizedQuery)
    );
  }, [soundStickers, normalizedQuery]);

  const isSoundTabActive = selectedCategory === 'sound_stickers' && !normalizedQuery;

  return (
    <AnimatedSheet
      isOpen={isOpen}
      onClose={onClose}
      zIndexClass="z-[9999]"
      ariaLabel="الملصقات والتعبيرات"
      containerClassName="items-center"
      backdropClassName="bg-black/65 backdrop-blur-sm"
      dragOffsetY={dragOffset}
      panelClassName="w-full max-w-2xl h-[62vh] max-h-[560px] bg-white dark:bg-[#0b0b0f] rounded-t-[28px] border-t border-zinc-200 dark:border-white/[0.08] shadow-[0_-12px_40px_rgba(0,0,0,0.12)] dark:shadow-[0_-16px_50px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom,0px)]"
    >
        {/* Hidden Video Input for Phone Gallery Picking */}
        <input
          ref={videoStickerInputRef}
          type="file"
          accept="video/mp4,video/webm,video/*"
          className="hidden"
          onChange={onUploadSoundSticker}
        />

        {/* 1. Compact Top Bar: Drag Handle + Search Pill + Close Button */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="shrink-0 cursor-grab active:cursor-grabbing"
        >
          <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-white/15 mx-auto mt-2.5 mb-3" />

          <div className="px-4 pb-2 flex items-center gap-2.5">
            <div className="relative flex-1 flex items-center">
              <Search className="w-4 h-4 absolute right-3.5 text-zinc-400 dark:text-zinc-500 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث في الملصقات..."
                className="w-full h-10 pr-10 pl-9 rounded-full bg-[#F4F4F8] dark:bg-white/[0.05] border border-zinc-200/80 dark:border-white/[0.07] text-[13.5px] text-[#09090B] dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:border-purple-400 dark:focus:border-fuchsia-500/50 focus:outline-none transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="مسح البحث"
                  className="absolute left-2.5 w-6 h-6 rounded-full text-zinc-500 hover:text-[#09090B] hover:bg-zinc-200/80 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/[0.08] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق قائمة الملصقات"
              className="w-9 h-9 rounded-full bg-[#F4F4F8] hover:bg-zinc-200/80 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-zinc-600 hover:text-[#09090B] dark:text-zinc-400 dark:hover:text-white active:scale-90 transition-all flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2. Borderless One-Tap Quick Reactions Strip */}
        {!normalizedQuery && (
          <div className="px-4 py-2.5 flex items-center justify-between border-b border-zinc-200/70 dark:border-white/[0.05] shrink-0">
            {QUICK_REACTIONS.map((item) => (
              <button
                key={item.hex}
                type="button"
                onClick={() => onSendSticker(item.hex)}
                title={item.title}
                aria-label={item.title}
                className="min-w-[42px] min-h-[40px] flex items-center justify-center text-[24px] leading-none hover:scale-[1.15] active:scale-90 transition-transform cursor-pointer"
              >
                {item.emoji}
              </button>
            ))}
          </div>
        )}

        {/* 3. Modern вιѕнσ Segmented Pill Tabs */}
        <div className="px-4 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('sound_stickers');
              setSearchQuery('');
            }}
            className={`rounded-full h-9 px-4 text-[13px] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all active:scale-95 cursor-pointer ${
              isSoundTabActive
                ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white font-semibold shadow-[0_0_16px_rgba(192,38,211,0.3)]'
                : 'bg-[#F4F4F8] text-zinc-600 hover:text-[#09090B] dark:bg-white/[0.05] dark:text-zinc-400 dark:hover:text-zinc-200 font-medium'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5 shrink-0" />
            <span>ملصقات ناطقة</span>
          </button>

          {OPENMOJI_CATEGORIES.map((cat) => {
            const isActive = selectedCategory === cat.id && !normalizedQuery;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat.id);
                  setSearchQuery('');
                }}
                className={`rounded-full h-9 px-4 text-[13px] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all active:scale-95 cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white font-semibold shadow-[0_0_16px_rgba(192,38,211,0.3)]'
                    : 'bg-[#F4F4F8] text-zinc-600 hover:text-[#09090B] dark:bg-white/[0.05] dark:text-zinc-400 dark:hover:text-zinc-200 font-medium'
                }`}
              >
                <span className="text-[14px] leading-none">{cat.icon}</span>
                <span>{cat.name}</span>
              </button>
            );
          })}
        </div>

        {/* 4. Spacious Scrollable Sticker Grid */}
        <div className="flex-1 overflow-y-auto px-4 pb-6 pt-1 scroll-container">
          {isSoundTabActive ? (
            <div className="grid grid-cols-3 gap-2.5">
              {/* Integrated First Grid Tile: + إضافة ملصق */}
              <button
                type="button"
                disabled={isUploadingVideoSticker}
                onClick={() => videoStickerInputRef.current?.click()}
                title="اختر فيديو من هاتفك لإضافته كملصق ناطق"
                className="aspect-square rounded-2xl border border-dashed border-fuchsia-400/60 dark:border-fuchsia-500/35 bg-fuchsia-50 dark:bg-fuchsia-500/[0.06] hover:bg-fuchsia-100/70 dark:hover:bg-fuchsia-500/[0.12] flex flex-col items-center justify-center gap-1.5 text-fuchsia-700 dark:text-fuchsia-300 text-[12.5px] font-medium active:scale-95 transition-all cursor-pointer disabled:opacity-50"
              >
                {isUploadingVideoSticker ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin text-fuchsia-600 dark:text-fuchsia-300" />
                    <span>جاري الرفع...</span>
                  </>
                ) : (
                  <>
                    <div className="w-8 h-8 rounded-full bg-fuchsia-100 dark:bg-fuchsia-500/15 flex items-center justify-center">
                      <Plus className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-300" />
                    </div>
                    <span>إضافة ملصق</span>
                  </>
                )}
              </button>

              {soundStickers.map((sticker) => {
                const cleanUrl = sticker.url.split('#')[0];
                return (
                  <button
                    key={sticker.id}
                    type="button"
                    onClick={() => onSendVideoSticker(sticker.url)}
                    title={sticker.title}
                    className="group relative aspect-square rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:border-fuchsia-500/35 overflow-hidden active:scale-95 transition-all cursor-pointer text-start"
                  >
                    <video
                      src={cleanUrl}
                      playsInline
                      muted
                      loop
                      preload="metadata"
                      onMouseEnter={(e) => {
                        try {
                          e.currentTarget.play().catch(() => {});
                        } catch {}
                      }}
                      onMouseLeave={(e) => {
                        try {
                          e.currentTarget.pause();
                          e.currentTarget.currentTime = 0;
                        } catch {}
                      }}
                      className="absolute inset-0 w-full h-full object-cover pointer-events-none group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />
                    <div className="absolute top-1.5 end-1.5 w-6 h-6 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center pointer-events-none">
                      <Volume2 className="w-3 h-3 text-white/90" />
                    </div>
                    <span className="absolute inset-x-2 bottom-1.5 text-[10.5px] font-medium text-white/90 truncate drop-shadow pointer-events-none">
                      {sticker.title}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : normalizedQuery &&
            displayedStickers.length === 0 &&
            matchedSoundStickers.length === 0 ? (
            <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center px-6">
              <Sticker className="w-8 h-8 text-zinc-400 dark:text-zinc-600 mb-2 stroke-[1.5]" />
              <p className="text-[13.5px] font-medium text-zinc-700 dark:text-zinc-300">لا توجد ملصقات مطابقة</p>
              <p className="text-[12px] text-zinc-500 mt-1">
                جرب البحث بكلمات مثل: فرح، قلب، نار، تصفيق
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {normalizedQuery && matchedSoundStickers.length > 0 && (
                <div className="grid grid-cols-3 gap-2.5">
                  {matchedSoundStickers.map((sticker) => {
                    const cleanUrl = sticker.url.split('#')[0];
                    return (
                      <button
                        key={sticker.id}
                        type="button"
                        onClick={() => onSendVideoSticker(sticker.url)}
                        title={sticker.title}
                        className="group relative aspect-square rounded-2xl bg-[#F4F4F8] dark:bg-white/[0.03] border border-zinc-200/80 dark:border-white/[0.06] hover:border-fuchsia-400 dark:hover:border-fuchsia-500/35 overflow-hidden active:scale-95 transition-all cursor-pointer text-start"
                      >
                        <video
                          src={cleanUrl}
                          playsInline
                          muted
                          loop
                          preload="metadata"
                          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />
                        <div className="absolute top-1.5 end-1.5 w-6 h-6 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center pointer-events-none">
                          <Volume2 className="w-3 h-3 text-white/90" />
                        </div>
                        <span className="absolute inset-x-2 bottom-1.5 text-[10.5px] font-medium text-white/90 truncate drop-shadow pointer-events-none">
                          {sticker.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {displayedStickers.length > 0 && (
                <div className="grid grid-cols-6 gap-2">
                  {displayedStickers.map((sticker) => {
                    const displayUrl = getOpenMojiStickerUrl(sticker.hex);
                    return (
                      <button
                        key={sticker.hex}
                        type="button"
                        onClick={() => onSendSticker(sticker.hex)}
                        title={sticker.title}
                        aria-label={sticker.title}
                        className="aspect-square rounded-2xl bg-[#F4F4F8] hover:bg-zinc-200/80 dark:bg-white/[0.025] dark:hover:bg-white/[0.08] active:scale-90 transition-all flex items-center justify-center p-1.5 cursor-pointer group"
                      >
                        <img
                          src={displayUrl}
                          alt={sticker.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 sm:w-10 sm:h-10 object-contain transition-transform duration-150 group-hover:scale-110 pointer-events-none"
                          onError={(e) => handleOpenMojiImageError(e, sticker.hex)}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </AnimatedSheet>
  );
};

export default ChatStickerSheet;
