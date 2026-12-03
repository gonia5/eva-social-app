import React from 'react';
import { useEva } from '../context/EvaContext';
import { ShieldAlert, LogOut, Clock, UserCheck } from 'lucide-react';
import { EvaLogo } from './EvaLogo';
import { getRemainingBanLabel } from '../lib/security';

export const BannedScreen: React.FC = () => {
  const { currentUser, setIsAuthModalOpen, logout, isLoggingOut } = useEva();

  const bannedUntilRaw = currentUser?.bannedUntil || (currentUser as any)?.banned_until || null;
  const remainingLabel = getRemainingBanLabel(bannedUntilRaw);
  const banReason =
    currentUser?.banReason || (currentUser as any)?.ban_reason || '';

  const handleLogout = async () => {
    if (isLoggingOut) return;
    try {
      await logout();
    } catch {}
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[200] bg-white dark:bg-[#000000] text-[#09090B] dark:text-white flex items-center justify-center p-5 select-none transition-colors duration-200"
    >
      <div className="w-full max-w-md rounded-[28px] p-6 sm:p-8 bg-[#F8F8FB] dark:bg-[#0B0B0F] border border-zinc-200 dark:border-rose-500/30 text-center space-y-5 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        <div className="flex justify-center">
          <EvaLogo size="lg" animate />
        </div>

        <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-500 dark:text-rose-400 mx-auto">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div className="space-y-1.5">
          <h2 className="text-[19px] font-bold text-[#09090B] dark:text-white tracking-tight">
            تم تعليق الحساب
          </h2>
          <p className="text-[13px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
            تم تعليق هذا الحساب لمخالفة إرشادات وضوابط مجتمع{' '}
            <span dir="ltr" className="font-semibold text-[#09090B] dark:text-white">
              вιѕнσ
            </span>
            .
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-300 text-[12px] font-semibold">
          <Clock className="w-3.5 h-3.5" />
          <span>{remainingLabel}</span>
        </div>

        {banReason && (
          <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/25 text-[12.5px] text-rose-700 dark:text-rose-200 text-right space-y-1">
            <span className="font-bold block">سبب الإجراء الإداري:</span>
            <p className="opacity-90 leading-relaxed">{banReason}</p>
          </div>
        )}

        <div className="pt-3 border-t border-zinc-200 dark:border-white/[0.08] flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => setIsAuthModalOpen(true)}
            className="w-full h-12 rounded-2xl bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white font-bold text-[13.5px] flex items-center justify-center gap-2 shadow-[0_6px_22px_rgba(192,38,211,0.35)] active:scale-[0.98] transition-transform cursor-pointer"
          >
            <UserCheck className="w-4 h-4" />
            <span>تسجيل الدخول بحساب آخر</span>
          </button>

          <button
            type="button"
            disabled={isLoggingOut}
            onClick={handleLogout}
            className="w-full h-11 rounded-2xl bg-zinc-100 hover:bg-zinc-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] border border-zinc-200 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 text-[13px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
          >
            <LogOut className="w-4 h-4" />
            <span>{isLoggingOut ? 'جاري تسجيل الخروج...' : 'تسجيل الخروج'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
