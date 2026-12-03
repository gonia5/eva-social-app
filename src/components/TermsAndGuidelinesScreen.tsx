import React, { useCallback, useEffect } from 'react';
import { ShieldCheck, Users, MessageCircle, Award, Flag } from 'lucide-react';
import { useEva } from '../context/EvaContext';
import { AnimatedScreen } from './MotionPrimitives';

export interface TermsAndGuidelinesScreenProps {
  onBack?: () => void;
}

const BackIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-5 h-5"
  >
    <path d="M5 12h14M12 5l7 7-7 7" />
  </svg>
);

const FileTextHeaderIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-5 h-5"
  >
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
    <line x1="10" y1="9" x2="8" y2="9" />
  </svg>
);

const BrandWordmark = () => (
  <span dir="ltr" className="inline-block font-bold tracking-wider text-[#09090B] dark:text-white">
    вιѕн
    <span className="bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] bg-clip-text text-transparent">
      σ
    </span>
  </span>
);

export const TermsAndGuidelinesScreen: React.FC<TermsAndGuidelinesScreenProps> = ({ onBack }) => {
  const { goBack, registerBackHandler } = useEva();

  const handleClose = useCallback(() => {
    if (onBack) {
      onBack();
    } else {
      goBack();
    }
  }, [onBack, goBack]);

  useEffect(() => {
    if (!registerBackHandler) return;
    return registerBackHandler(() => {
      handleClose();
      return true;
    });
  }, [registerBackHandler, handleClose]);

  const policyCards: Array<{
    num: string;
    title: string;
    icon: React.ReactNode;
    body: React.ReactNode;
  }> = [
    {
      num: '01',
      title: 'معايير المجتمع والمحتوى',
      icon: <Users className="w-[18px] h-[18px]" />,
      body: 'يُمنع نشر أي محتوى مسيء، عنيف، غير لائق، أو ينتهك خصوصية الآخرين أو حقوقهم، كما يُمنع انتحال الشخصيات أو إرسال رسائل مزعجة (Spam).',
    },
    {
      num: '02',
      title: 'ملكية الحساب والخصوصية',
      icon: <ShieldCheck className="w-[18px] h-[18px]" />,
      body: (
        <>
          أنت المسؤول عن حماية بريدك الإلكتروني وكلمة مرورك. تُحفظ بياناتك وجلساتك بشكل مشفّر، ولا تقوم{' '}
          <BrandWordmark /> ببيع بياناتك الشخصية لأي طرف ثالث.
        </>
      ),
    },
    {
      num: '03',
      title: 'القصص، Bishot، والمحادثات',
      icon: <MessageCircle className="w-[18px] h-[18px]" />,
      body: 'تختفي القصص تلقائياً بعد 24 ساعة من نشرها. يمكنك كتم القصص أو حظر أي مستخدم في أي وقت، كما يملك مشرفو المجموعات صلاحية إدارة الأعضاء وتجميد المحادثة.',
    },
    {
      num: '04',
      title: 'نظام النقاط والمستويات',
      icon: <Award className="w-[18px] h-[18px]" />,
      body: 'تُمنح النقاط مقابل التفاعل الحقيقي والتسجيل اليومي؛ أي محاولة للتلاعب بالنظام تعرّض الحساب لإلغاء النقاط أو التقييد.',
    },
    {
      num: '05',
      title: 'البلاغات وإجراءات الإدارة',
      icon: <Flag className="w-[18px] h-[18px]" />,
      body: (
        <>
          يحق لفريق إدارة <BrandWordmark /> مراجعة البلاغات وحذف المحتوى المخالف أو تقييد/حظر الحسابات المخالفة مؤقتاً أو نهائياً للحفاظ على أمان المنصة.
        </>
      ),
    },
  ];

  return (
    <AnimatedScreen
      transitionKey="bisho-terms-screen"
      direction="push"
      className="fixed inset-0 z-[60] w-full h-[100dvh] bg-[#F6F6F9] dark:bg-[#000000] text-[#09090B] dark:text-white overflow-y-auto scroll-container transition-colors duration-200"
    >
      <div dir="rtl" className="max-w-xl mx-auto w-full min-h-full flex flex-col">
        {/* Sticky Frosted Header */}
        <header className="sticky top-0 z-20 h-14 px-4 backdrop-blur-xl bg-white/90 dark:bg-[#000000]/85 border-b border-zinc-200/80 dark:border-white/[0.06] flex items-center justify-between transition-colors">
          <button
            type="button"
            onClick={handleClose}
            aria-label="رجوع"
            className="w-9 h-9 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] text-[#09090B] dark:text-white flex items-center justify-center active:scale-90 transition-all cursor-pointer hover:bg-zinc-200/70 dark:hover:bg-white/[0.1]"
          >
            <BackIcon />
          </button>

          <h1 className="text-[16px] font-bold text-[#09090B] dark:text-white tracking-tight">
            الشروط والاستخدام
          </h1>

          <div className="w-9" aria-hidden="true" />
        </header>

        {/* Scrollable Content */}
        <main className="px-4 pt-4 pb-28 space-y-3.5">
          {/* Top Intro Banner */}
          <section className="p-4 rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs dark:shadow-none relative overflow-hidden transition-colors">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-12 -right-10 w-40 h-40 rounded-full bg-gradient-to-br from-[#7C3AED]/20 via-[#C026D3]/15 to-transparent blur-3xl opacity-60 dark:opacity-50"
            />
            <div className="relative z-10 flex items-start gap-3">
              <div className="w-10 h-10 rounded-[13px] bg-[#F4F4F8] border border-zinc-200/70 text-[#9333EA] dark:bg-white/[0.06] dark:border-white/[0.07] dark:text-[#E879F9] flex items-center justify-center shrink-0">
                <FileTextHeaderIcon />
              </div>
              <div className="min-w-0 flex-1 text-right">
                <h2 className="text-[15.5px] font-bold text-[#09090B] dark:text-white leading-snug">
                  شروط استخدام منصة <BrandWordmark />
                </h2>
                <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F4F4F8] dark:bg-white/[0.06] text-zinc-500 dark:text-zinc-400">
                  آخر تحديث: نوفمبر 2026
                </span>
              </div>
            </div>

            <p className="relative z-10 mt-3 text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-400">
              باستخدامك لتطبيق <BrandWordmark />، فإنك توافق على هذه الشروط المصمّمة لحماية حسابك وضمان مجتمع آمن ومحترم للجميع.
            </p>
          </section>

          {/* 5 Clear, Scannable Policy Cards */}
          {policyCards.map((item) => (
            <section
              key={item.num}
              className="p-4 rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs dark:shadow-none transition-colors"
            >
              <div className="flex items-center justify-between gap-3 mb-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-[12px] bg-[#F4F4F8] border border-zinc-200/70 text-[#9333EA] dark:bg-white/[0.06] dark:border-white/[0.07] dark:text-[#E879F9] flex items-center justify-center shrink-0">
                    {item.icon}
                  </div>
                  <h3 className="text-[14.5px] font-bold text-[#09090B] dark:text-zinc-100 leading-snug">
                    {item.title}
                  </h3>
                </div>
                <span
                  dir="ltr"
                  className="text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full bg-fuchsia-500/10 text-[#9333EA] dark:text-[#E879F9] shrink-0"
                >
                  {item.num}
                </span>
              </div>

              <p className="text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                {item.body}
              </p>
            </section>
          ))}
        </main>
      </div>
    </AnimatedScreen>
  );
};

export default TermsAndGuidelinesScreen;
