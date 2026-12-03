import React, { useState, useEffect } from 'react';
import {
  X,
  BellOff,
  Bell,
  Image as ImageIcon,
  Trash2,
  Info,
  ChevronLeft,
  Check,
  Sparkles,
} from 'lucide-react';
import { useEvaProfile } from '../context/EvaProfileContext';

export const EVA_AI_MUTED_KEY = 'eva_ai_muted';
export const EVA_AI_WALLPAPER_KEY = 'eva_ai_wallpaper';
export const EVA_AI_MODEL_VERSION = '1.0.0.0 beta';

export type EvaWallpaperId =
  | 'default'
  | 'midnight_nebula'
  | 'cyber_emerald'
  | 'dark_grid'
  | 'obsidian_gold'
  | 'neon_violet';

export interface EvaAIWallpaper {
  id: EvaWallpaperId;
  label: string;
  subtitle: string;
  chatStyle: React.CSSProperties;
  previewStyle: React.CSSProperties;
}

export const EVA_AI_WALLPAPERS: EvaAIWallpaper[] = [
  {
    id: 'default',
    label: 'الافتراضي',
    subtitle: 'أسود عميق',
    chatStyle: {
      backgroundColor: '#0a0a0c',
      backgroundImage: 'none',
    },
    previewStyle: {
      backgroundColor: '#0a0a0c',
    },
  },
  {
    id: 'midnight_nebula',
    label: 'سديم بنفسجي',
    subtitle: 'Midnight Nebula',
    chatStyle: {
      backgroundColor: '#09080f',
      backgroundImage:
        'radial-gradient(ellipse 80% 55% at 20% 15%, rgba(124, 58, 237, 0.28) 0%, transparent 62%), radial-gradient(ellipse 75% 55% at 85% 82%, rgba(67, 56, 202, 0.24) 0%, transparent 60%)',
    },
    previewStyle: {
      backgroundColor: '#09080f',
      backgroundImage:
        'radial-gradient(circle at 25% 25%, rgba(139, 92, 246, 0.5) 0%, transparent 65%), radial-gradient(circle at 80% 80%, rgba(79, 70, 229, 0.42) 0%, transparent 60%)',
    },
  },
  {
    id: 'cyber_emerald',
    label: 'سايبر زمردي',
    subtitle: 'Cyber Emerald',
    chatStyle: {
      backgroundColor: '#070b0a',
      backgroundImage:
        'radial-gradient(ellipse 75% 50% at 82% 16%, rgba(16, 185, 129, 0.22) 0%, transparent 60%), radial-gradient(ellipse 80% 55% at 15% 85%, rgba(6, 95, 70, 0.28) 0%, transparent 62%)',
    },
    previewStyle: {
      backgroundColor: '#070b0a',
      backgroundImage:
        'radial-gradient(circle at 75% 22%, rgba(16, 185, 129, 0.45) 0%, transparent 62%), radial-gradient(circle at 20% 82%, rgba(5, 150, 105, 0.4) 0%, transparent 60%)',
    },
  },
  {
    id: 'dark_grid',
    label: 'شبكة هندسية',
    subtitle: 'Dark Grid',
    chatStyle: {
      backgroundColor: '#09090d',
      backgroundImage:
        'linear-gradient(to right, rgba(255, 255, 255, 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.045) 1px, transparent 1px), radial-gradient(ellipse 70% 45% at 50% 0%, rgba(99, 102, 241, 0.14) 0%, transparent 70%)',
      backgroundSize: '26px 26px, 26px 26px, 100% 100%',
    },
    previewStyle: {
      backgroundColor: '#09090d',
      backgroundImage:
        'linear-gradient(to right, rgba(255, 255, 255, 0.11) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.11) 1px, transparent 1px)',
      backgroundSize: '14px 14px',
    },
  },
  {
    id: 'obsidian_gold',
    label: 'غسق ذهبي',
    subtitle: 'Obsidian Gold',
    chatStyle: {
      backgroundColor: '#0c0a08',
      backgroundImage:
        'radial-gradient(ellipse 75% 50% at 78% 15%, rgba(245, 158, 11, 0.18) 0%, transparent 58%), radial-gradient(ellipse 80% 55% at 18% 86%, rgba(180, 83, 9, 0.22) 0%, transparent 62%)',
    },
    previewStyle: {
      backgroundColor: '#0c0a08',
      backgroundImage:
        'radial-gradient(circle at 75% 22%, rgba(245, 158, 11, 0.42) 0%, transparent 62%), radial-gradient(circle at 22% 82%, rgba(217, 119, 6, 0.35) 0%, transparent 60%)',
    },
  },
  {
    id: 'neon_violet',
    label: 'موجة نيون',
    subtitle: 'Neon Violet',
    chatStyle: {
      backgroundColor: '#0a0811',
      backgroundImage:
        'radial-gradient(ellipse 75% 52% at 18% 18%, rgba(217, 70, 239, 0.22) 0%, transparent 58%), radial-gradient(ellipse 75% 55% at 84% 78%, rgba(139, 92, 246, 0.26) 0%, transparent 60%), linear-gradient(160deg, #0b0812 0%, #120919 55%, #09090d 100%)',
    },
    previewStyle: {
      backgroundColor: '#0a0811',
      backgroundImage:
        'radial-gradient(circle at 22% 24%, rgba(232, 121, 249, 0.45) 0%, transparent 60%), radial-gradient(circle at 80% 78%, rgba(139, 92, 246, 0.48) 0%, transparent 60%)',
    },
  },
];

export function getEvaWallpaperById(id: string | null | undefined): EvaAIWallpaper {
  return EVA_AI_WALLPAPERS.find((w) => w.id === id) || EVA_AI_WALLPAPERS[0];
}

export const getEvaWallpaperPreset = getEvaWallpaperById;

export function loadSavedEvaMuted(): boolean {
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      return localStorage.getItem(EVA_AI_MUTED_KEY) === 'true';
    }
  } catch {
    // Ignore storage errors
  }
  return false;
}

export function loadSavedEvaWallpaper(): EvaWallpaperId {
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(EVA_AI_WALLPAPER_KEY);
      if (saved && EVA_AI_WALLPAPERS.some((w) => w.id === saved)) {
        return saved as EvaWallpaperId;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return 'default';
}

export interface EvaAISettingsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  activeWallpaperId: EvaWallpaperId;
  onSelectWallpaper: (wallpaperId: EvaWallpaperId) => void;
  onResetChat: () => void;
  avatarFailed: boolean;
  onAvatarError: () => void;
}

export const EvaAISettingsSheet: React.FC<EvaAISettingsSheetProps> = ({
  isOpen,
  onClose,
  isMuted,
  onToggleMute,
  activeWallpaperId,
  onSelectWallpaper,
  onResetChat,
  avatarFailed,
  onAvatarError,
}) => {
  const { evaName, evaAvatar } = useEvaProfile();
  const [isAboutOpen, setIsAboutOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setIsAboutOpen(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[95500] flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-sm modal-backdrop-transition gpu-layer"
      onClick={onClose}
    >
      {/* Main iOS-Style Settings Sheet */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#121217]/95 backdrop-blur-md border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl shadow-[0_-12px_48px_rgba(0,0,0,0.65)] overflow-hidden sheet-transition gpu-layer max-h-[88dvh] flex flex-col"
      >
        {/* iOS Drag Handle */}
        <div className="flex justify-center pt-3 pb-1 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Sheet Header */}
        <div className="px-5 pt-3 pb-3.5 flex items-center justify-between border-b border-white/[0.06] shrink-0">
          <div className="flex items-center gap-2.5">
            {avatarFailed ? (
              <div className="w-8 h-8 rounded-full bg-zinc-800 border border-white/10 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-purple-300" />
              </div>
            ) : (
              <img
                src={evaAvatar}
                alt={evaName}
                referrerPolicy="no-referrer"
                onError={onAvatarError}
                className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
              />
            )}
            <div>
              <h3 className="text-[15px] font-bold text-white leading-tight">إعدادات {evaName}</h3>
              <p className="text-[11px] text-zinc-400 leading-tight mt-0.5">تخصيص الدردشة والتنبيهات</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الإعدادات"
            className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-zinc-300 hover:text-white flex items-center justify-center transition-[transform,background-color] duration-150 active:scale-90 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Settings Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {/* 1. كتم الرسائل (Mute Messages / Sounds) */}
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors duration-150 ${
                    isMuted
                      ? 'bg-rose-500/15 text-rose-300 border border-rose-500/25'
                      : 'bg-white/[0.07] text-zinc-200 border border-white/10'
                  }`}
                >
                  {isMuted ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white">كتم الرسائل</div>
                  <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                    كتم التنبيهات والتشغيل التلقائي للرسائل الصوتية
                  </p>
                </div>
              </div>

              {/* iOS-Style Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={isMuted}
                aria-label="كتم الرسائل"
                onClick={onToggleMute}
                dir="ltr"
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 cursor-pointer focus:outline-none ${
                  isMuted ? 'bg-emerald-500' : 'bg-zinc-700/80'
                }`}
              >
                <span
                  className={`inline-block h-6 w-6 rounded-full bg-white shadow-md transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                    isMuted ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* 2. خلفية الدردشة (6 Curated Live Wallpapers) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-0.5">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-purple-300" />
                <span className="text-sm font-semibold text-white">خلفية الدردشة</span>
              </div>
              <span className="text-[11px] text-zinc-500">معاينة فورية</span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {EVA_AI_WALLPAPERS.map((wp) => {
                const isSelected = wp.id === activeWallpaperId;
                return (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={() => onSelectWallpaper(wp.id)}
                    aria-pressed={isSelected}
                    className={`group relative flex flex-col items-center rounded-2xl p-1.5 transition-[transform,border-color,background-color] duration-150 active:scale-95 cursor-pointer border ${
                      isSelected
                        ? 'border-purple-400/90 bg-purple-500/10 shadow-[0_0_20px_rgba(168,85,247,0.22)]'
                        : 'border-white/[0.08] bg-white/[0.03] hover:border-white/20'
                    }`}
                  >
                    {/* Live Swatch Preview with Mini Chat Bubbles */}
                    <div
                      style={wp.previewStyle}
                      className="relative w-full aspect-[4/3] rounded-xl overflow-hidden border border-white/[0.08] flex flex-col justify-end gap-1 p-1.5"
                    >
                      <span className="self-start w-8 h-1.5 rounded-full bg-white/20" />
                      <span className="self-end w-10 h-1.5 rounded-full bg-white/35" />

                      {isSelected && (
                        <span className="absolute top-1.5 left-1.5 w-5 h-5 rounded-full bg-purple-500 text-white flex items-center justify-center shadow-md ring-2 ring-black/60">
                          <Check className="w-3 h-3" strokeWidth={3} />
                        </span>
                      )}
                    </div>

                    <span
                      className={`mt-1.5 text-[11px] font-semibold truncate w-full text-center ${
                        isSelected ? 'text-white' : 'text-zinc-300'
                      }`}
                    >
                      {wp.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3 & 4. Action Rows: حول النموذج & مسح المحادثة */}
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] divide-y divide-white/[0.06] overflow-hidden">
            {/* حول النموذج */}
            <button
              type="button"
              onClick={() => setIsAboutOpen(true)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.04] active:bg-white/[0.06] transition-colors cursor-pointer text-right"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-400/25 text-indigo-300 flex items-center justify-center shrink-0">
                  <Info className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">حول النموذج</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">معلومات التطوير والإصدار</div>
                </div>
              </div>
              <ChevronLeft className="w-4 h-4 text-zinc-500 shrink-0" />
            </button>

            {/* مسح المحادثة */}
            <button
              type="button"
              onClick={() => {
                onResetChat();
                onClose();
              }}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-rose-500/[0.07] active:bg-rose-500/[0.12] transition-colors cursor-pointer text-right"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-500/12 border border-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-rose-400">مسح المحادثة</div>
                  <div className="text-[11px] text-zinc-500 mt-0.5">بدء محادثة جديدة من الصفر</div>
                </div>
              </div>
            </button>
          </div>

          {/* 5. Version Footer */}
          <p className="text-xs text-zinc-500 font-mono text-center mt-6">
            الإصدار: <span dir="ltr">{EVA_AI_MODEL_VERSION}</span>
          </p>
        </div>
      </div>

      {/* Sub-Modal: حول النموذج (About the Model) */}
      {isAboutOpen && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setIsAboutOpen(false);
          }}
          className="fixed inset-0 z-[95600] flex items-center justify-center px-5 bg-black/70 backdrop-blur-md animate-in fade-in duration-150 gpu-layer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#14141b]/95 backdrop-blur-md border border-white/12 p-6 shadow-2xl text-center animate-in zoom-in-95 duration-200 gpu-layer"
          >
            {/* Avatar */}
            <div className="mx-auto w-16 h-16 rounded-full overflow-hidden ring-2 ring-purple-400/40 shadow-lg bg-zinc-900 flex items-center justify-center">
              {avatarFailed ? (
                <Sparkles className="w-7 h-7 text-purple-300" />
              ) : (
                <img
                  src={evaAvatar}
                  alt={evaName}
                  referrerPolicy="no-referrer"
                  onError={onAvatarError}
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            <h4 className="mt-4 text-lg font-bold text-white">حول النموذج — {evaName}</h4>

            {/* Exact Required Arabic Description */}
            <p className="mt-3 text-sm text-zinc-300 leading-relaxed">
              تم تطوير النموذج عبر Baishou. يرجى قراءة رقم الإصدار في حال تم تعطيل النموذج، وتحديث التطبيق للاستمرار في الدعم — رين.
            </p>

            {/* Version Badge */}
            <div className="mt-4 flex justify-center">
              <span
                dir="ltr"
                className="inline-flex items-center px-3 py-1 rounded-full bg-white/[0.07] border border-white/10 text-xs font-mono font-semibold text-purple-200"
              >
                {EVA_AI_MODEL_VERSION}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsAboutOpen(false)}
              className="mt-6 w-full py-2.5 rounded-2xl bg-white text-zinc-950 font-bold text-sm hover:bg-zinc-200 active:scale-95 transition-[transform,background-color] duration-150 cursor-pointer"
            >
              حسناً
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default EvaAISettingsSheet;
