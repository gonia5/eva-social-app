import React from 'react';
import { useEva } from '../context/EvaContext';
import { ShieldAlert, LogOut, UserCheck } from 'lucide-react';
import { EvaLogo } from './EvaLogo';

export const BannedScreen: React.FC = () => {
  const { currentUser, setIsAuthModalOpen, logout } = useEva();

  return (
    <div className="fixed inset-0 z-50 bg-[#07060D] flex items-center justify-center p-4">
      <div className="w-full max-w-md glass-card rounded-3xl p-6 sm:p-8 border border-rose-500/40 text-center space-y-5 shadow-2xl bg-gradient-to-b from-[#180C14] to-[#0D070B] animate-in fade-in zoom-in-95 duration-200">
        <div className="flex justify-center">
          <EvaLogo size="lg" animate />
        </div>

        <div className="w-16 h-16 rounded-2xl bg-rose-950/80 border border-rose-500/50 flex items-center justify-center text-rose-400 mx-auto shadow-lg shadow-rose-950/50">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div>
          <h2 className="text-lg font-bold text-white tracking-tight">تم تعليق الحساب</h2>
          <p className="text-xs text-rose-300/90 mt-1.5 leading-relaxed">
            تم تعليق هذا الحساب لمخالفة قوانين وضوابط مجتمع EVA Social.
          </p>
        </div>

        {currentUser?.banReason && (
          <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-900/60 text-xs text-rose-200 text-start space-y-1">
            <span className="font-bold text-rose-300 block">سبب الإجراء الإداري:</span>
            <p className="text-[11px] opacity-90">{currentUser.banReason}</p>
          </div>
        )}

        <div className="pt-3 border-t border-rose-900/30 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setIsAuthModalOpen(true)}
            className="w-full py-3 rounded-xl gradient-neon text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md"
          >
            <UserCheck className="w-4 h-4" />
            <span>تسجيل الدخول بحساب آخر</span>
          </button>

          <button
            type="button"
            onClick={logout}
            className="w-full py-2.5 rounded-xl bg-[#150A10] border border-rose-900/40 text-slate-400 hover:text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>الخروج للوضع التجريبي</span>
          </button>
        </div>
      </div>
    </div>
  );
};
