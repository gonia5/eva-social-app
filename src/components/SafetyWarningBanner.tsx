import React, { useEffect, useState } from 'react';
import { ShieldAlert, ChevronDown, X, ImageOff, Lock, Ban } from 'lucide-react';

export interface SafetyWarningBannerProps {
  visible: boolean;
  isBlocking?: boolean;
  isAlreadyBlocked?: boolean;
  onDismiss: () => void;
  onBlockUser: () => void;
}

export const SafetyWarningBanner: React.FC<SafetyWarningBannerProps> = ({
  visible,
  isBlocking = false,
  isAlreadyBlocked = false,
  onDismiss,
  onBlockUser,
}) => {
  const [expanded, setExpanded] = useState(false);

  // Reset expanded state when banner is dismissed so reopening starts compact
  useEffect(() => {
    if (!visible) {
      setExpanded(false);
    }
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      dir="rtl"
      className="relative z-20 w-full shrink-0 bg-[#180b10]/95 backdrop-blur-md border-b border-rose-500/20 px-3.5 py-2.5 text-right transition-all select-none"
    >
      {/* Collapsed Default Single-Line Row */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex items-center gap-2 min-w-0 flex-1 text-right cursor-pointer"
        >
          <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
          <p className="text-xs text-rose-100/90 truncate">
            <span className="font-semibold text-rose-300">تنبيه أمان:</span>{' '}
            هذا الحساب غير موثوق، توخَّ الحذر.
          </p>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="flex items-center gap-1 text-[11px] font-medium text-rose-300 hover:text-rose-200 px-2 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/15 active:scale-95 transition cursor-pointer"
          >
            <span>{expanded ? 'عرض أقل' : 'عرض المزيد'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-300 ease-out ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="إغلاق التنبيه"
            title="إغلاق مؤقت"
            className="p-1 text-zinc-400 hover:text-zinc-200 rounded-full hover:bg-white/5 active:scale-90 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Smooth Collapsible Details via CSS Grid (300ms ease-out) */}
      <div
        className={`grid transition-all duration-300 ease-out ${
          expanded
            ? 'grid-rows-[1fr] opacity-100 mt-2.5'
            : 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
        }`}
      >
        <div className="overflow-hidden">
          <div className="pt-2.5 border-t border-rose-500/15 space-y-2.5">
            <p className="text-[11.5px] leading-relaxed text-zinc-300">
              رصد نظام الحماية سلوكاً وألفاظاً مخالفة من هذا المستخدم، لذا لا يُنصح بالوثوق به:
            </p>

            <ul className="space-y-1.5 text-[11.5px] text-rose-100/85">
              <li className="flex items-start gap-2">
                <ImageOff className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                <span>لا تشارك صورك الخاصة أو أي مقاطع شخصية معه.</span>
              </li>
              <li className="flex items-start gap-2">
                <Lock className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                <span>احفظ بياناتك السرية (رقم الهاتف، العنوان، الحسابات) بعيداً عنه.</span>
              </li>
            </ul>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                disabled={isBlocking || isAlreadyBlocked}
                onClick={onBlockUser}
                className="flex items-center gap-1.5 text-[11px] font-medium text-rose-300 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/25 px-3 py-1.5 rounded-xl active:scale-95 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>
                  {isBlocking
                    ? 'جاري الحظر...'
                    : isAlreadyBlocked
                    ? 'تم حظر المستخدم'
                    : 'حظر المستخدم'}
                </span>
              </button>

              <button
                type="button"
                onClick={onDismiss}
                className="text-[11px] text-zinc-400 hover:text-zinc-200 px-2 py-1 rounded-lg hover:bg-white/5 active:scale-95 transition cursor-pointer"
              >
                فهمت، إخفاء
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
