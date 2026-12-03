import React from 'react';
import { RotateCcw, Sparkles, Frame } from 'lucide-react';
import {
  BISHO_SIGNATURE_FILTERS,
  BishoFilterId,
} from '../lib/bishoSignatureEffects';

interface BishoFilterBarProps {
  activeFilterId: BishoFilterId;
  intensity: number; // 0..100
  studioFrame: boolean;
  onChangeFilter: (filterId: BishoFilterId) => void;
  onChangeIntensity: (intensity: number) => void;
  onToggleStudioFrame: () => void;
  onReset: () => void;
  compact?: boolean;
  className?: string;
}

export const BishoFilterBar: React.FC<BishoFilterBarProps> = ({
  activeFilterId,
  intensity,
  studioFrame,
  onChangeFilter,
  onChangeIntensity,
  onToggleStudioFrame,
  onReset,
  compact = false,
  className = '',
}) => {
  const isModified = activeFilterId !== 'natural' || studioFrame;

  return (
    <div
      dir="rtl"
      className={`w-full rounded-2xl bg-black/55 backdrop-blur-xl border border-white/12 ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'
      } ${className}`}
    >
      {/* Header row: BISHO Signature badge + Studio Frame toggle + Quick Reset */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-purple-200">
          <Sparkles className="w-3.5 h-3.5 text-purple-400" />
          <span>بيشو ✨</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleStudioFrame}
            className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition-all flex items-center gap-1 border ${
              studioFrame
                ? 'bg-purple-500/25 border-purple-400/70 text-purple-100 shadow-[0_0_12px_rgba(168,85,247,0.35)]'
                : 'bg-white/5 border-white/15 text-white/75 hover:bg-white/10'
            }`}
          >
            <Frame className="w-3 h-3" />
            <span>إطار بيشو</span>
          </button>

          {isModified && (
            <button
              type="button"
              onClick={onReset}
              className="px-2 py-1 rounded-full bg-white/8 hover:bg-white/15 border border-white/12 text-[10px] font-semibold text-white/80 flex items-center gap-1 transition active:scale-95"
              title="إعادة تعيين"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>طبيعي</span>
            </button>
          )}
        </div>
      </div>

      {/* Circular Gradient Swatches */}
      <div className="w-full overflow-x-auto no-scrollbar py-0.5">
        <div className="flex items-center gap-2.5 min-w-max px-0.5">
          {BISHO_SIGNATURE_FILTERS.map((filter) => {
            const isActive = filter.id === activeFilterId;
            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => onChangeFilter(filter.id)}
                className="flex flex-col items-center gap-1 group focus:outline-none"
              >
                <div
                  style={
                    isActive
                      ? { boxShadow: `0 0 14px ${filter.ringGlow}` }
                      : undefined
                  }
                  className={`${
                    compact ? 'w-9 h-9' : 'w-10 h-10'
                  } rounded-full p-[2px] transition-all duration-200 ${
                    isActive
                      ? 'ring-2 ring-purple-400 scale-105'
                      : 'ring-1 ring-white/20 opacity-80 group-hover:opacity-100 group-active:scale-95'
                  }`}
                >
                  <div
                    className={`w-full h-full rounded-full bg-gradient-to-br ${filter.swatchGradient} flex items-center justify-center`}
                  >
                    {filter.isSignature && (
                      <span className="w-1.5 h-1.5 rounded-full bg-white/85 shadow-sm" />
                    )}
                  </div>
                </div>
                <span
                  className={`text-[10px] leading-tight whitespace-nowrap transition-colors ${
                    isActive ? 'text-purple-200 font-bold' : 'text-white/70 font-medium'
                  }`}
                >
                  {filter.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Smooth 0%–100% Intensity Slider (only shown when a BISHO grade is active) */}
      {activeFilterId !== 'natural' && (
        <div className="flex items-center gap-2.5 pt-0.5 px-0.5">
          <span className="text-[10px] font-semibold text-white/70 shrink-0">قوة الفلتر</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={intensity}
            onChange={(e) => onChangeIntensity(Number(e.target.value))}
            className="flex-1 h-1.5 rounded-full accent-purple-400 cursor-pointer bg-white/15"
          />
          <span className="text-[10px] font-bold text-purple-200 tabular-nums w-8 text-left">
            {intensity}%
          </span>
        </div>
      )}
    </div>
  );
};

/**
 * Lightweight WYSIWYG CSS preview overlay for BISHO Studio Frame used in StoryCreatorModal's
 * 120fps transform preview (matches canvas drawBishoStudioFrame exactly on publish).
 */
export const BishoStudioFrameOverlay: React.FC = () => {
  const now = new Date();
  const stamp = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(
    now.getDate()
  ).padStart(2, '0')}  ${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;

  return (
    <div className="pointer-events-none absolute inset-0 z-[16] p-3.5 sm:p-4">
      <div className="relative w-full h-full rounded-[22px] border border-purple-300/65 shadow-[0_0_20px_rgba(168,85,247,0.45),inset_0_0_0_1px_rgba(255,255,255,0.14)]">
        {/* Corner viewfinder ticks */}
        <span className="absolute top-3 left-3 w-3.5 h-3.5 border-t border-l border-white/50 rounded-tl-sm" />
        <span className="absolute top-3 right-3 w-3.5 h-3.5 border-t border-r border-white/50 rounded-tr-sm" />
        <span className="absolute bottom-3 left-3 w-3.5 h-3.5 border-b border-l border-white/50 rounded-bl-sm" />
        <span className="absolute bottom-3 right-3 w-3.5 h-3.5 border-b border-r border-white/50 rounded-br-sm" />

        {/* Studio footer: BISHO wordmark with glowing purple O + crisp date/time */}
        <div
          dir="ltr"
          className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-2"
        >
          <div className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-full bg-black/45 border border-purple-300/30 backdrop-blur-sm">
            <span className="text-[11px] font-extrabold tracking-wider text-white/95 leading-none">
              BISH
            </span>
            <span className="w-2.5 h-2.5 rounded-full border-[2px] border-purple-400 shadow-[0_0_8px_#A855F7] flex items-center justify-center">
              <span className="w-1 h-1 rounded-full bg-fuchsia-200" />
            </span>
          </div>

          <div className="px-2.5 py-1 rounded-full bg-black/40 border border-white/15 backdrop-blur-sm font-mono text-[10px] font-semibold text-white/90 leading-none tabular-nums">
            {stamp}
          </div>
        </div>
      </div>
    </div>
  );
};

export default BishoFilterBar;
