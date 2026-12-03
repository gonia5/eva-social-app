import React from 'react';
import { ShieldAlert, Loader2, Clock, X } from 'lucide-react';
import { MEDIA_MODERATION_CHECKING_LABEL } from '../lib/mediaModeration';

interface InlineModerationAlertProps {
  reason: string | null | undefined;
  onDismiss?: () => void;
  className?: string;
}

/**
 * Muted crimson inline notice displayed inside publish modals/composers when media is rejected.
 * Replaces intrusive full-screen warning popups.
 */
export const InlineModerationAlert: React.FC<InlineModerationAlertProps> = ({
  reason,
  onDismiss,
  className = '',
}) => {
  if (!reason) return null;

  return (
    <div
      dir="rtl"
      role="alert"
      className={`flex items-start gap-2.5 px-3 py-2.5 rounded-xl bg-rose-500/[0.12] border border-rose-500/30 text-rose-200 text-xs leading-relaxed animate-blocked-msg-shake ${className}`}
    >
      <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
      <p className="flex-1 text-right font-medium text-rose-100/95">{reason}</p>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="إغلاق التنبيه"
          className="p-0.5 rounded-md text-rose-300/70 hover:text-rose-100 hover:bg-rose-500/20 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

interface InlineModerationCheckingProps {
  label?: string;
  className?: string;
}

/**
 * Soft inline indicator rendered inside buttons or preview cards during the 1-3s AI moderation check.
 */
export const InlineModerationChecking: React.FC<InlineModerationCheckingProps> = ({
  label = MEDIA_MODERATION_CHECKING_LABEL,
  className = '',
}) => (
  <span
    dir="rtl"
    className={`inline-flex items-center gap-1.5 text-xs font-medium text-violet-200 ${className}`}
  >
    <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-300 shrink-0" />
    <span>{label}</span>
  </span>
);

interface PendingReviewBadgeProps {
  className?: string;
  compact?: boolean;
}

/**
 * Visible only to the content author (or admins) when an uploaded Post/Reel/Story is held for admin review.
 */
export const PendingReviewBadge: React.FC<PendingReviewBadgeProps> = ({
  className = '',
  compact = false,
}) => (
  <span
    dir="rtl"
    title="هذا المحتوى قيد المراجعة الإدارية ولا يظهر للعامة حتى الموافقة عليه"
    className={`inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-200 font-bold select-none backdrop-blur-md ${
      compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
    } ${className}`}
  >
    <Clock className={compact ? 'w-2.5 h-2.5 text-amber-300' : 'w-3 h-3 text-amber-300'} />
    <span>قيد المراجعة</span>
  </span>
);
