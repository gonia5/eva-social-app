import React, { useState } from 'react';
import { useEva } from '../context/EvaContext';
import { Flag, X, ShieldAlert } from 'lucide-react';

export const ReportModal: React.FC = () => {
  const { activeReportTarget, setActiveReportTarget, submitReport } = useEva();

  const [category, setCategory] = useState('spam');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!activeReportTarget) return null;

  const categories = [
    { id: 'spam', label: 'رسائل مزعجة أو روابط ترويجية (Spam)' },
    { id: 'harassment', label: 'مضايقة أو تنمر ضد الآخرين' },
    { id: 'inappropriate_media', label: 'محتوى أو وسائط غير لائقة' },
    { id: 'hate_speech', label: 'خطاب كراهية أو تمييز' },
    { id: 'misinformation', label: 'معلومات مضللة أو انتحال شخصية' },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;

    setIsSubmitting(true);
    try {
      await submitReport(
        activeReportTarget.type,
        activeReportTarget.id,
        activeReportTarget.name,
        category,
        reason.trim()
      );
      setActiveReportTarget(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
      <div className="w-full max-w-md glass-card rounded-3xl p-5 sm:p-6 border border-rose-500/30 bg-[#0F0B18] shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-violet-500/20">
          <div className="flex items-center gap-2 text-rose-400">
            <ShieldAlert className="w-5 h-5" />
            <h3 className="text-sm font-bold text-white">إبلاغ عن مخالفة</h3>
          </div>
          <button
            type="button"
            onClick={() => setActiveReportTarget(null)}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-900/50 text-xs text-rose-200">
          الهدف: <span className="font-bold text-white">{activeReportTarget.name}</span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="block text-slate-300 font-semibold mb-1.5">نوع المخالفة:</label>
            <div className="space-y-1.5">
              {categories.map((c) => (
                <label
                  key={c.id}
                  className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    category === c.id
                      ? 'bg-rose-950/40 border-rose-500 text-white'
                      : 'bg-[#0A0814] border-violet-500/15 text-slate-400 hover:text-slate-200'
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
            <label className="block text-slate-300 font-semibold mb-1.5">تفاصيل البلاغ:</label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="يرجى توضيح سبب البلاغ لمساعدة فريق الإشراف..."
              rows={3}
              className="w-full p-3 rounded-xl bg-[#090714] border border-violet-500/20 text-white placeholder:text-slate-600 focus:outline-none focus:border-rose-500 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-violet-500/15">
            <button
              type="button"
              onClick={() => setActiveReportTarget(null)}
              className="px-4 py-2 rounded-xl text-slate-400 hover:text-white"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !reason.trim()}
              className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold shadow-md disabled:opacity-50"
            >
              {isSubmitting ? 'جاري الإرسال...' : 'إرسال البلاغ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
