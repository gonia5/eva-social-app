import React from 'react';
import { Eye, ChevronUp, X, MessageCircle } from 'lucide-react';
import { getAvatarOrDefault, DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';
import { AnimatedSheet } from './MotionPrimitives';

export interface StoryViewerItem {
  id: string;
  username: string;
  displayName?: string;
  handle?: string;
  avatar: string;
  viewed_at?: string;
}

function formatRelativeViewTime(dateValue?: string | number | null): string {
  if (!dateValue) return '';
  const ts = new Date(dateValue).getTime();
  if (Number.isNaN(ts) || ts <= 0) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `منذ ${diffHours} س`;
  const diffDays = Math.floor(diffHours / 24);
  return `منذ ${diffDays} ي`;
}

function normalizeHandleSlug(raw?: string): string {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .split('@')[0]
    .trim();
}

interface StoryViewersTriggerProps {
  viewers: StoryViewerItem[];
  onOpen: () => void;
}

export const StoryViewersTrigger: React.FC<StoryViewersTriggerProps> = ({
  viewers,
  onOpen,
}) => {
  const count = viewers.length;
  const previewAvatars = viewers.slice(0, 3);

  return (
    <button
      type="button"
      dir="rtl"
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      title="مشاهدو القصة"
      aria-label={`المشاهدات ${count}`}
      className="h-10 px-3.5 rounded-full bg-black/45 hover:bg-black/60 backdrop-blur-md border border-white/10 shadow-[0_6px_24px_rgba(0,0,0,0.45)] flex items-center gap-2 active:scale-95 transition-all cursor-pointer"
    >
      {count > 0 ? (
        <div dir="ltr" className="flex items-center shrink-0">
          {previewAvatars.map((viewer, idx) => (
            <img
              key={viewer.id || idx}
              src={getAvatarOrDefault(viewer.avatar, viewer.username)}
              onError={(e) => {
                if (e.currentTarget.src !== DEFAULT_USER_AVATAR_SVG) {
                  e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                }
              }}
              alt={viewer.username}
              className="w-6 h-6 rounded-full object-cover ring-[1.5px] ring-black -ml-2 first:ml-0 bg-zinc-900"
            />
          ))}
        </div>
      ) : (
        <Eye className="w-4 h-4 text-white/80 shrink-0" />
      )}

      <span className="text-[13px] font-semibold text-white tabular-nums whitespace-nowrap">
        {count === 0
          ? '0 مشاهدة'
          : count === 1
          ? '1 مشاهدة'
          : count <= 10
          ? `${count} مشاهدات`
          : `${count} مشاهدة`}
      </span>

      <ChevronUp className="w-3.5 h-3.5 text-white/70 shrink-0" />
    </button>
  );
};

interface StoryViewersSheetProps {
  isOpen: boolean;
  viewers: StoryViewerItem[];
  onClose: () => void;
  onSelectViewer: (viewer: StoryViewerItem) => void;
  onQuickMessage?: (viewer: StoryViewerItem) => void;
}

export const StoryViewersSheet: React.FC<StoryViewersSheetProps> = ({
  isOpen,
  viewers,
  onClose,
  onSelectViewer,
  onQuickMessage,
}) => {
  return (
    <AnimatedSheet
      isOpen={isOpen}
      onClose={onClose}
      portal={false}
      zIndexClass="z-50"
      ariaLabel="المشاهدات"
      stopPropagationOnBackdrop
      backdropClassName="bg-black/50"
      panelClassName="w-full bg-[#0B0B0F]/95 backdrop-blur-2xl rounded-t-[28px] border-t border-white/[0.08] max-h-[58vh] flex flex-col overflow-hidden shadow-[0_-12px_40px_rgba(0,0,0,0.65)]"
    >
        {/* Minimal Drag Handle */}
        <div className="w-10 h-1 rounded-full bg-white/15 mx-auto mt-2.5 mb-2 shrink-0" />

        {/* Clutter-Free Single-Row Header */}
        <div className="px-5 pb-3.5 border-b border-white/[0.06] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Eye className="w-5 h-5 text-[#E879F9] shrink-0" />
            <h3 className="text-[16px] font-bold text-white tracking-tight">المشاهدات</h3>
            <span className="px-2 py-0.5 rounded-full bg-fuchsia-500/15 border border-fuchsia-400/20 text-fuchsia-300 text-[12px] font-bold tabular-nums">
              {viewers.length}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="إغلاق المشاهدات"
            className="w-8 h-8 rounded-full bg-white/[0.06] text-zinc-400 hover:text-white flex items-center justify-center active:scale-90 transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Viewers List */}
        <div className="flex-1 overflow-y-auto px-4 py-2 space-y-1 no-scrollbar pb-[max(env(safe-area-inset-bottom,0px),12px)]">
          {viewers.length === 0 ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2">
              <div className="w-10 h-10 rounded-full bg-white/[0.04] text-zinc-500 flex items-center justify-center">
                <Eye className="w-5 h-5" />
              </div>
              <span className="text-[13.5px] text-zinc-500">لا توجد مشاهدات بعد</span>
            </div>
          ) : (
            viewers.map((viewer, idx) => {
              const handleSlug = normalizeHandleSlug(viewer.handle || viewer.username);
              const primaryName =
                (viewer.displayName && viewer.displayName.trim()) ||
                handleSlug ||
                viewer.username ||
                'مستخدم';
              const relativeTime = formatRelativeViewTime(viewer.viewed_at);
              const secondaryLabel = handleSlug
                ? relativeTime
                  ? `@${handleSlug} · ${relativeTime}`
                  : `@${handleSlug}`
                : relativeTime;

              return (
                <div
                  key={viewer.id || idx}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectViewer(viewer);
                  }}
                  className="px-2 py-2.5 rounded-2xl flex items-center justify-between gap-3 active:bg-white/[0.05] hover:bg-white/[0.03] transition-colors cursor-pointer"
                >
                  {/* Right: Avatar + Clean Name & Handle/Time */}
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <img
                      src={getAvatarOrDefault(viewer.avatar, primaryName)}
                      onError={(e) => {
                        if (e.currentTarget.src !== DEFAULT_USER_AVATAR_SVG) {
                          e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                        }
                      }}
                      alt={primaryName}
                      className="w-11 h-11 rounded-full object-cover ring-1 ring-white/10 shrink-0 bg-zinc-900"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[14.5px] font-semibold text-white truncate">
                        {primaryName}
                      </div>
                      {secondaryLabel && (
                        <div className="text-[12px] text-zinc-500 truncate mt-0.5" dir="auto">
                          {secondaryLabel}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Left: Minimal Frosted Quick-Action Icon */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onQuickMessage) {
                        onQuickMessage(viewer);
                      } else {
                        onSelectViewer(viewer);
                      }
                    }}
                    title={onQuickMessage ? 'إرسال رسالة' : 'عرض الملف الشخصي'}
                    aria-label={onQuickMessage ? `مراسلة ${primaryName}` : `عرض ملف ${primaryName}`}
                    className="w-9 h-9 rounded-full bg-white/[0.05] text-zinc-400 hover:text-fuchsia-300 hover:bg-fuchsia-500/10 flex items-center justify-center active:scale-90 transition-all shrink-0 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </AnimatedSheet>
  );
};
