import React, { useState } from 'react';
import { useEva } from '../context/EvaContext';
import {
  Flame,
  Award,
  Clock,
  Sparkles,
  CheckCircle2,
  Users,
  MessageSquare,
  Gift,
} from 'lucide-react';

export const DiscussionsScreen: React.FC = () => {
  const { currentUser, updateUserXp, showToast, setIsCreatePostOpen, requireAuth } = useEva();

  const [pollVoted, setPollVoted] = useState<number | null>(null);
  const [pollCounts, setPollCounts] = useState([45, 82, 31]);

  const handleVote = (idx: number) => {
    if (!requireAuth('سجّل دخولك للمشاركة في استطلاع المجتمع')) return;
    if (pollVoted !== null) return;
    setPollVoted(idx);
    setPollCounts((prev) => {
      const updated = [...prev];
      updated[idx] += 1;
      return updated;
    });
    if (currentUser) {
      updateUserXp(currentUser.id, 10, 'مشاركة في استطلاع المجتمع');
    }
    showToast('تم تسجيل صوتك في الاستطلاع!', '+10 XP', 'success');
  };

  const totalVotes = pollCounts.reduce((a, b) => a + b, 0);

  return (
    <div className="w-full pb-24 pt-3 space-y-5">
      {/* Hero Banner for Community Contests */}
      <div className="relative rounded-2xl overflow-hidden glass-card p-5 border border-violet-500/30 bg-gradient-to-br from-[#120F24] via-[#1A1435] to-[#100D22] shadow-xl">
        <div className="absolute top-0 end-0 w-36 h-36 bg-pink-500/10 rounded-full blur-2xl" />
        <div className="relative z-10">
          <div className="flex items-center gap-2 text-pink-400 text-xs font-bold mb-1.5">
            <Flame className="w-4 h-4 fill-pink-500" />
            <span>مسابقات وتحديات EVA الكبرى</span>
          </div>
          <h2 className="text-base font-extrabold text-white tracking-tight leading-snug">
            تحدي التصميم الفضائي والنيون 🚀🎨
          </h2>
          <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
            شارك أفضل تصميم واجهة مستخدم أو رسمة نيونية مستوحاة من فضاء EVA مع هاشتاغ #تحدي_التصميم_الفضائي للفوز برتبة VIP و +500 XP!
          </p>

          <div className="flex items-center justify-between mt-4 pt-3 border-t border-violet-500/20 text-xs">
            <div className="flex items-center gap-1.5 text-amber-400 font-semibold">
              <Gift className="w-4 h-4" />
              <span>الجائزة: 500 XP + شارة النخبة</span>
            </div>
            <button
              type="button"
              onClick={() => setIsCreatePostOpen(true)}
              className="px-3.5 py-1.5 rounded-xl gradient-neon text-white font-bold text-xs shadow-md hover:opacity-90"
            >
              شارك الآن
            </button>
          </div>
        </div>
      </div>

      {/* Community Poll */}
      <div className="glass-card rounded-2xl p-4 border border-violet-500/20">
        <div className="flex items-center justify-between mb-3 pb-2 border-b border-violet-500/15">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-xl bg-violet-950/60 border border-violet-500/30 text-violet-300">
              <Sparkles className="w-4 h-4" />
            </div>
            <h3 className="text-xs font-bold text-white">استطلاع المجتمع الأسبوعي</h3>
          </div>
          <span className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
            <Clock className="w-3 h-3" />
            <span>ينتهي خلال يومين</span>
          </span>
        </div>

        <p className="text-xs text-slate-200 font-medium mb-3.5 leading-relaxed">
          ما هي الإضافة التي تفضل رؤيتها أولاً في التحديث القادم لمنصة EVA؟
        </p>

        <div className="space-y-2">
          {[
            { label: 'غرف صوتية مباشرة ومساحات تفاعلية (Audio Spaces)', idx: 0 },
            { label: 'سوق للشارات والسمات النيونية المخصصة (Neon Theme Store)', idx: 1 },
            { label: 'نظام بطولات الألعاب الجماعية السريعة (Gaming Arena)', idx: 2 },
          ].map((opt) => {
            const count = pollCounts[opt.idx];
            const pct = Math.round((count / totalVotes) * 100);
            const isSelected = pollVoted === opt.idx;

            return (
              <div
                key={opt.idx}
                onClick={() => handleVote(opt.idx)}
                className={`relative overflow-hidden p-3 rounded-xl border text-xs font-medium cursor-pointer transition-all ${
                  pollVoted !== null
                    ? isSelected
                      ? 'border-violet-500 bg-violet-950/40 text-white'
                      : 'border-violet-500/15 bg-[#0D0B1A] text-slate-300'
                    : 'border-violet-500/20 bg-[#0E0C1D] hover:border-violet-500/40 hover:bg-[#141128] text-slate-200'
                }`}
              >
                {/* Progress fill bar if voted */}
                {pollVoted !== null && (
                  <div
                    className={`absolute inset-y-0 start-0 ${
                      isSelected ? 'bg-violet-600/30' : 'bg-slate-800/40'
                    } transition-all duration-500`}
                    style={{ width: `${pct}%` }}
                  />
                )}

                <div className="relative z-10 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {isSelected && <CheckCircle2 className="w-4 h-4 text-pink-400 shrink-0" />}
                    <span>{opt.label}</span>
                  </div>
                  {pollVoted !== null && (
                    <span className="font-bold text-[11px] font-mono tabular-nums text-violet-300">
                      {pct}%
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-400 mt-3 pt-2 border-t border-violet-500/10">
          <span className="flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-violet-400" />
            <span>{totalVotes} صوت مسجل</span>
          </span>
          {pollVoted === null ? (
            <span className="text-violet-300 font-semibold">+10 XP عند التصويت</span>
          ) : (
            <span className="text-emerald-400 font-semibold">تم تسجيل تصويتك ✓</span>
          )}
        </div>
      </div>

      {/* Community Challenge Cards */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold text-slate-300 px-1">تحديات نشطة الآن:</h3>

        <div className="glass-card rounded-2xl p-4 border border-violet-500/20 flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <Award className="w-4 h-4 text-blue-400" />
              <span>تحدي حل الألغاز البرمجية السريعة</span>
            </div>
            <p className="text-[11px] text-slate-300">
              شارك الحل الأمثل لألغاز بايثون وخوارزميات الترتيب في مجتمع التقنية.
            </p>
            <div className="text-[10px] text-slate-400 pt-1">
              <span>المشرف: @sarah_designer</span>
              <span className="mx-1.5">·</span>
              <span className="text-pink-400">+75 XP للمتميزين</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsCreatePostOpen(true)}
            className="px-3 py-1.5 rounded-xl bg-violet-950/60 hover:bg-violet-900/60 border border-violet-500/30 text-violet-200 text-xs font-bold shrink-0"
          >
            مشاركة
          </button>
        </div>
      </div>
    </div>
  );
};
