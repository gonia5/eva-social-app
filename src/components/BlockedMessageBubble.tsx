import React, { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';

export interface BlockedMessageBubbleProps {
  id: string;
  content: string;
  noticeText?: string;
  onExpire: (id: string) => void;
}

export const BlockedMessageBubble: React.FC<BlockedMessageBubbleProps> = React.memo(
  ({ id, content, noticeText, onExpire }) => {
    const [exiting, setExiting] = useState(false);
    const onExpireRef = useRef(onExpire);
    onExpireRef.current = onExpire;

    useEffect(() => {
      const fadeTimer = setTimeout(() => setExiting(true), 5300);
      const removeTimer = setTimeout(() => onExpireRef.current(id), 6000);
      return () => {
        clearTimeout(fadeTimer);
        clearTimeout(removeTimer);
      };
    }, [id]);

    return (
      <div
        className={`grid w-full transition-all duration-700 ease-out will-change-[grid-template-rows,opacity,transform,filter] ${
          exiting
            ? 'grid-rows-[0fr] opacity-0 blur-[6px] scale-95 my-0 pointer-events-none'
            : 'grid-rows-[1fr] opacity-100 blur-0 scale-100 mt-3 mb-0.5'
        }`}
      >
        <div className="overflow-hidden">
          {/* Row aligned identically to sender messages in RTL: alert on the right, blocked bubble on the left */}
          <div className="flex items-center justify-end gap-2.5 w-full" dir="rtl">
            {/* Side warning notice right next to the bubble */}
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-500/[0.08] border border-rose-500/20 max-w-[56%] select-none">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 shrink-0" />
              <span className="text-[11px] leading-snug text-rose-600/90 dark:text-rose-300/90">
                {noticeText || 'تم حظر الرسالة · يُرجى الالتزام بأدب الحوار'}
              </span>
            </div>

            {/* Blocked message bubble with 350ms shake, 6s shrink bar, and status underneath (no trash icon) */}
            <div className="flex flex-col items-end max-w-[50%]">
              <div className="relative overflow-hidden px-3.5 py-2 rounded-[20px] rounded-bl-[6px] bg-rose-500/[0.12] border border-rose-500/30 text-rose-700/80 dark:text-rose-200/75 text-[14.5px] leading-[1.35] break-words animate-blocked-msg-shake select-none">
                <span className="line-through decoration-rose-400/60 whitespace-pre-line break-words">
                  {content}
                </span>
                {/* Ultra-thin 2px countdown progress bar shrinking from 100% to 0% over 6s */}
                <div className="absolute bottom-0 right-0 left-0 h-[2px] bg-rose-500/20">
                  <div className="h-full bg-rose-400/80 animate-blocked-msg-shrink origin-right" />
                </div>
              </div>
              <span className="text-[10px] text-rose-500/80 dark:text-rose-400/70 mt-1 px-1 select-none">
                لم تصل للطرف الآخر
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

BlockedMessageBubble.displayName = 'BlockedMessageBubble';
