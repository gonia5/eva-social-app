import React, { useEffect, useState } from 'react';
import { Loader2, MoreHorizontal, Plus, PlusCircle, Trash2 } from 'lucide-react';
import { AnimatedSheet } from './MotionPrimitives';
import { StoryViewerItem, StoryViewersTrigger } from './StoryViewersSheet';

interface StoryOwnerFooterBarProps {
  viewers: StoryViewerItem[];
  onOpenViewers: () => void;
  onAddStory: () => void;
  onOpenOptions: () => void;
}

export const StoryOwnerFooterBar: React.FC<StoryOwnerFooterBarProps> = ({
  viewers,
  onOpenViewers,
  onAddStory,
  onOpenOptions,
}) => {
  return (
    <div
      dir="rtl"
      onClick={(e) => e.stopPropagation()}
      className="w-full flex items-center justify-between px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 gap-3"
    >
      {/* Right side (RTL start): Sleek glass viewers pill */}
      <StoryViewersTrigger viewers={viewers} onOpen={onOpenViewers} />

      {/* Left side (RTL end): Refined frosted-glass "+ إضافة" & "•••" controls */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAddStory();
          }}
          className="h-10 px-3.5 rounded-full bg-black/45 hover:bg-black/60 backdrop-blur-md border border-white/10 text-white text-[13px] font-semibold flex items-center gap-1.5 shadow-[0_6px_24px_rgba(0,0,0,0.45)] active:scale-95 transition-all cursor-pointer whitespace-nowrap"
          title="إضافة قصة جديدة"
          aria-label="إضافة قصة جديدة"
        >
          <Plus className="w-4 h-4 text-[#E879F9] stroke-[2.5] shrink-0" />
          <span>إضافة</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenOptions();
          }}
          className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/60 backdrop-blur-md border border-white/10 text-white flex items-center justify-center shadow-[0_6px_24px_rgba(0,0,0,0.45)] active:scale-95 transition-all cursor-pointer"
          title="خيارات القصة"
          aria-label="خيارات القصة"
        >
          <MoreHorizontal className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};

interface StoryOwnerOptionsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onAddNewStory: () => void;
  onConfirmDelete: () => Promise<void> | void;
  portal?: boolean;
}

export const StoryOwnerOptionsSheet: React.FC<StoryOwnerOptionsSheetProps> = ({
  isOpen,
  onClose,
  onAddNewStory,
  onConfirmDelete,
  portal = false,
}) => {
  const [mode, setMode] = useState<'menu' | 'confirm'>('menu');
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMode('menu');
      setIsDeleting(false);
    }
  }, [isOpen]);

  const handleClose = () => {
    if (isDeleting) return;
    onClose();
  };

  const handlePermanentDelete = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      await onConfirmDelete();
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <AnimatedSheet
      isOpen={isOpen}
      onClose={handleClose}
      portal={portal}
      zIndexClass="z-[70]"
      dir="rtl"
      ariaLabel="خيارات القصة"
      stopPropagationOnBackdrop
      closeOnBackdropClick={!isDeleting}
      closeOnEscape={!isDeleting}
      backdropClassName="bg-black/60 backdrop-blur-[2px]"
      panelClassName="w-full rounded-t-3xl bg-[#111116]/95 backdrop-blur-xl border-t border-white/10 shadow-[0_-12px_40px_rgba(0,0,0,0.75)] px-4 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
    >
      {/* Slim Drag Handle */}
      <div className="w-10 h-1 rounded-full bg-white/15 mx-auto mb-3.5" />

      {mode === 'menu' ? (
        <div className="space-y-2 animate-in fade-in duration-150">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              onAddNewStory();
            }}
            className="w-full min-h-[50px] px-4 py-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] flex items-center gap-3 text-right text-white text-[14.5px] font-semibold active:scale-[0.98] transition-all cursor-pointer"
          >
            <span className="w-9 h-9 rounded-full bg-fuchsia-500/15 text-[#E879F9] flex items-center justify-center shrink-0">
              <PlusCircle className="w-5 h-5 stroke-[2]" />
            </span>
            <span>إضافة قصة جديدة</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMode('confirm');
            }}
            className="w-full min-h-[50px] px-4 py-3 rounded-2xl bg-red-500/[0.08] hover:bg-red-500/[0.14] border border-red-500/15 flex items-center gap-3 text-right text-red-400 text-[14.5px] font-semibold active:scale-[0.98] transition-all cursor-pointer"
          >
            <span className="w-9 h-9 rounded-full bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
              <Trash2 className="w-[18px] h-[18px] stroke-[2]" />
            </span>
            <span>حذف القصة</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleClose();
            }}
            className="w-full min-h-[48px] mt-1 px-4 py-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] text-center text-zinc-300 text-[14px] font-semibold active:scale-[0.98] transition-all cursor-pointer"
          >
            إلغاء
          </button>
        </div>
      ) : (
        <div className="space-y-4 pt-1 pb-1 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <div className="text-center px-2 space-y-1.5">
            <div className="w-11 h-11 rounded-full bg-red-500/15 border border-red-500/25 text-red-400 flex items-center justify-center mx-auto mb-2.5">
              <Trash2 className="w-5 h-5" />
            </div>
            <h3 className="text-[16px] font-bold text-white">
              هل أنت متأكد من حذف هذه القصة؟
            </h3>
            <p className="text-[12.5px] text-zinc-400 leading-relaxed">
              سيتم حذف هذه القصة فقط ولن يظهر هذا الجزء في قصصك بعد الآن.
            </p>
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={isDeleting}
              onClick={(e) => {
                e.stopPropagation();
                void handlePermanentDelete();
              }}
              className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-red-500/90 hover:bg-red-500 text-white text-[14px] font-bold flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(239,68,68,0.3)] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري الحذف...</span>
                </>
              ) : (
                <span>حذف نهائي</span>
              )}
            </button>

            <button
              type="button"
              disabled={isDeleting}
              onClick={(e) => {
                e.stopPropagation();
                setMode('menu');
              }}
              className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-white text-[14px] font-semibold active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
            >
              تراجع
            </button>
          </div>
        </div>
      )}
    </AnimatedSheet>
  );
};
