import React, { useRef, useState } from 'react';
import { useEva } from '../context/EvaContext';
import { X, ShieldAlert } from 'lucide-react';
import { AnimatedModal } from './MotionPrimitives';

export const ReportModal: React.FC = () => {
  const { activeReportTarget, setActiveReportTarget, submitReport } = useEva();

  const [category, setCategory] = useState('spam');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const lastTargetRef = useRef(activeReportTarget);
  if (activeReportTarget) {
    lastTargetRef.current = activeReportTarget;
  }
  const displayTarget = activeReportTarget || lastTargetRef.current;

  const categories = [
    { id: 'spam', label: 'رسائل مزعجة أو روابط ترويجية (Spam)' },
    { id: 'harassment', label: 'مضايقة أو تنمر ضد الآخرين' },
    { id: 'inappropriate_media', label: 'محتوى أو وسائط غير لائقة' },
    { id: 'hate_speech', label: 'خطاب كراهية أو تمييز' },
    { id: 'misinformation', label: 'معلومات مضللة أو انتحال شخصية' },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim() || !displayTarget) return;

    setIsSubmitting(true);
    try {
      await submitReport(
        displayTarget.type,
        displayTarget.id,
        displayTarget.name,
        category,
        reason.trim()
      );
      setReason('');
      setActiveReportTarget(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatedModal
      isOpen={Boolean(activeReportTarget)}
      onClose={() => setActiveReportTarget(null)}
      zIndexClass="z-[130]"
      ariaLabel="إبلاغ عن مخالفة"
      backdropClassName="bg-black/55 dark:bg-black/80 backdrop-blur-md"
      panelClassName="w-full max-w-md glass-card rounded-3xl p-5 sm:p-6 border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#0F0B18] shadow-2xl space-y-4"
    >
      <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-violet-500/20">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <ShieldAlert className="w-5 h-5" />
          <h3 className="text-sm font-bold text-[#09090B] dark:text-white">إبلاغ عن مخالفة</h3>
        </div>
        <button
          type="button"
          onClick={() => setActiveReportTarget(null)}
          className="text-zinc-500 dark:text-slate-400 hover:text-[#09090B] dark:hover:text-white active:scale-[0.96] transition-transform duration-150 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-200">
        الهدف: <span className="font-bold text-rose-950 dark:text-white">{displayTarget?.name || ''}</span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        <div>
          <label className="block text-zinc-700 dark:text-slate-300 font-semibold mb-1.5">نوع المخالفة:</label>
          <div className="space-y-1.5">
            {categories.map((c) => (
              <label
                key={c.id}
                className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                  category === c.id
                    ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-400 dark:border-rose-500 text-rose-950 dark:text-white'
                    : 'bg-[#F4F4F8] dark:bg-[#0A0814] border-zinc-200 dark:border-violet-500/15 text-zinc-700 dark:text-slate-400 hover:text-[#09090B] dark:hover:text-slate-200'
                }`}
              >
                <input
                  type="radio"
                  name="reportCat"
                  checked={category === c.id}
                  onChange={() => setCategory(c.id)}
                  className="accent-pink-500"
                />
                <span>{c.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-zinc-700 dark:text-slate-300 font-semibold mb-1.5">تفاصيل البلاغ:</label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="يرجى توضيح سبب البلاغ لمساعدة فريق الإشراف..."
            rows={3}
            className="w-full p-3 rounded-xl bg-[#F4F4F8] dark:bg-[#090714] border border-zinc-200 dark:border-violet-500/20 text-[#09090B] dark:text-white placeholder:text-zinc-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-rose-500 text-xs"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-violet-500/15">
          <button
            type="button"
            onClick={() => setActiveReportTarget(null)}
            className="px-4 py-2 rounded-xl text-zinc-600 dark:text-slate-400 hover:text-[#09090B] dark:hover:text-white active:scale-[0.96] transition-transform duration-150 cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={isSubmitting || !reason.trim()}
            className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold shadow-md disabled:opacity-50 active:scale-[0.96] transition-transform duration-150 cursor-pointer"
          >
            {isSubmitting ? 'جاري الإرسال...' : 'إرسال البلاغ'}
          </button>
        </div>
      </form>
    </AnimatedModal>
  );
};
