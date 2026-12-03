import React from 'react';
import {
  Info,
  Share2,
  MessageCircle,
  Settings,
  Ban,
  ChevronLeft,
} from 'lucide-react';
import { AnimatedSheet } from './MotionPrimitives';

export interface ProfileOptionsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  isOwnProfile: boolean;
  isBlocked: boolean;
  canMessage?: boolean;
  onOpenAbout: () => void;
  onShareProfile: () => void;
  onSendMessage: () => void;
  onToggleBlock: () => void | Promise<void>;
  onOpenSettings: () => void;
}

interface SheetActionItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBoxClass: string;
  onClick: () => void;
}

export const ProfileOptionsSheet: React.FC<ProfileOptionsSheetProps> = ({
  isOpen,
  onClose,
  isOwnProfile,
  isBlocked,
  canMessage = true,
  onOpenAbout,
  onShareProfile,
  onSendMessage,
  onToggleBlock,
  onOpenSettings,
}) => {

  const mainActions: SheetActionItem[] = isOwnProfile
    ? [
        {
          id: 'about',
          label: 'حول هذا الحساب',
          icon: Info,
          iconBoxClass: 'bg-violet-100 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400',
          onClick: () => {
            onClose();
            onOpenAbout();
          },
        },
        {
          id: 'share',
          label: 'مشاركة الملف الشخصي',
          icon: Share2,
          iconBoxClass: 'bg-sky-100 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400',
          onClick: () => {
            onClose();
            onShareProfile();
          },
        },
        {
          id: 'settings',
          label: 'الإعدادات',
          icon: Settings,
          iconBoxClass: 'bg-purple-100 text-purple-600 dark:bg-purple-500/15 dark:text-purple-300',
          onClick: () => {
            onClose();
            onOpenSettings();
          },
        },
      ]
    : [
        {
          id: 'about',
          label: 'حول هذا الحساب',
          icon: Info,
          iconBoxClass: 'bg-violet-100 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400',
          onClick: () => {
            onClose();
            onOpenAbout();
          },
        },
        {
          id: 'share',
          label: 'مشاركة الملف الشخصي',
          icon: Share2,
          iconBoxClass: 'bg-sky-100 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400',
          onClick: () => {
            onClose();
            onShareProfile();
          },
        },
        ...(canMessage
          ? [
              {
                id: 'message',
                label: 'إرسال رسالة',
                icon: MessageCircle,
                iconBoxClass: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
                onClick: () => {
                  onClose();
                  onSendMessage();
                },
              },
            ]
          : []),
      ];

  return (
    <AnimatedSheet
      isOpen={isOpen}
      onClose={onClose}
      zIndexClass="z-[9999]"
      ariaLabel="خيارات الملف الشخصي"
      containerClassName="items-center"
      backdropClassName="bg-black/45 dark:bg-black/75 backdrop-blur-md"
      panelClassName="w-full max-w-md bg-white dark:bg-[#0c0c11] rounded-t-[30px] border-t border-zinc-200 dark:border-white/[0.08] px-4 pt-3 pb-[max(2rem,env(safe-area-inset-bottom,0px))] shadow-[0_-12px_40px_rgba(15,23,42,0.14)] dark:shadow-[0_-12px_40px_rgba(0,0,0,0.85)]"
    >
      {/* Top Drag Indicator Pill */}
      <div className="w-11 h-1 rounded-full bg-zinc-300 dark:bg-white/20 mx-auto mb-5" />

      {/* Main Actions Card */}
      <div className="rounded-2xl bg-[#F6F6F9] dark:bg-white/[0.04] border border-zinc-200/80 dark:border-white/[0.06] divide-y divide-zinc-200/80 dark:divide-white/[0.06] overflow-hidden">
        {mainActions.map((item) => {
          const IconComponent = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className="w-full h-[56px] px-4 flex items-center justify-between active:bg-zinc-200/70 dark:active:bg-white/[0.07] hover:bg-zinc-100 dark:hover:bg-white/[0.03] active:scale-[0.98] transition-transform duration-150 cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${item.iconBoxClass}`}
                >
                  <IconComponent className="w-[18px] h-[18px]" />
                </div>
                <span className="text-[15px] font-medium text-[#09090B] dark:text-zinc-100 truncate">
                  {item.label}
                </span>
              </div>
              <ChevronLeft className="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0" />
            </button>
          );
        })}
      </div>

      {/* Separated Danger Card (Other Users Only) */}
      {!isOwnProfile && (
        <button
          type="button"
          onClick={() => {
            onClose();
            void onToggleBlock();
          }}
          className="w-full mt-3 rounded-2xl bg-red-50 hover:bg-red-100/80 dark:bg-red-500/[0.08] dark:hover:bg-red-500/[0.12] border border-red-200/80 dark:border-red-500/[0.16] h-[56px] px-4 flex items-center gap-3.5 text-red-600 dark:text-red-400 font-medium text-[15px] active:scale-[0.96] transition-transform duration-150 cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-400 flex items-center justify-center shrink-0">
            <Ban className="w-[18px] h-[18px]" />
          </div>
          <span>{isBlocked ? 'إلغاء حظر المستخدم' : 'حظر هذا المستخدم'}</span>
        </button>
      )}

      {/* Clean Cancel Button */}
      <button
        type="button"
        onClick={onClose}
        className="w-full mt-3 h-12 rounded-2xl bg-[#F4F4F8] hover:bg-zinc-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] text-[#09090B] dark:text-zinc-200 font-medium text-[15px] active:scale-[0.96] transition-transform duration-150 cursor-pointer"
      >
        إلغاء
      </button>
    </AnimatedSheet>
  );
};

export default ProfileOptionsSheet;
