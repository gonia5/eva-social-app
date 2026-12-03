import React, { useCallback, useEffect, useState } from 'react';
import { Sparkles, MessageCircle, ShieldCheck } from 'lucide-react';
import { BishotIcon } from './BishotIcon';
import { useEva } from '../context/EvaContext';
import { AnimatedScreen } from './MotionPrimitives';

export interface AboutAppScreenProps {
  onBack?: () => void;
}

const PLANET_LOGO_SRC = '/assets/aistudio/file_00000000c41482129fb7fc046237b333_f7597b7a.png';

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

const BrandWordmark = ({ className = '' }: { className?: string }) => (
  <span dir="ltr" className={`inline-flex items-baseline font-extrabold tracking-wide ${className}`}>
    <span className="text-[#09090B] dark:text-white">вιѕн</span>
    <span className="bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] bg-clip-text text-transparent">
      σ
    </span>
  </span>
);

export const AboutAppScreen: React.FC<AboutAppScreenProps> = ({ onBack }) => {
  const { goBack, registerBackHandler } = useEva();
  const [imgFailed, setImgFailed] = useState(false);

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

  const highlights = [
    {
      title: 'تجربة بصرية سلسة',
      desc: 'تصميم عصري يدعم الوضع الداكن (OLED) والوضع المشرق بسلاسة 60fps.',
      icon: <Sparkles className="w-[18px] h-[18px]" />,
    },
    {
      title: 'محتوى تفاعلي متكامل',
      desc: 'منشورات، مقاطع Bishot، وقصص يومية بمدة 24 ساعة.',
      icon: <BishotIcon active className="w-[18px] h-[18px]" />,
    },
    {
      title: 'محادثات فورية ومجموعات',
      desc: 'دردشات فردية وجماعية مع رسائل صوتية، ملصقات، ومؤشر كتابة لحظي.',
      icon: <MessageCircle className="w-[18px] h-[18px]" />,
    },
    {
      title: 'مستويات وأمان حقيقي',
      desc: 'نظام نقاط وترقية مستويات عادل مع حماية كاملة لملكية حسابك.',
      icon: <ShieldCheck className="w-[18px] h-[18px]" />,
    },
  ];

  return (
    <AnimatedScreen
      transitionKey="bisho-about-screen"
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
            حول التطبيق
          </h1>

          <div className="w-9" aria-hidden="true" />
        </header>

        {/* Scrollable Content */}
        <main className="px-4 pt-6 pb-28 space-y-5">
          {/* 1. Centered Brand Hero */}
          <section className="flex flex-col items-center text-center pt-1">
            <div className="relative w-20 h-20 rounded-[24px] bg-[#0B0B0F] border border-fuchsia-500/25 shadow-[0_0_32px_rgba(192,38,211,0.3)] flex items-center justify-center overflow-hidden">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-[#7C3AED]/25 via-[#C026D3]/15 to-[#F472B6]/20"
              />
              {!imgFailed ? (
                <img
                  src={PLANET_LOGO_SRC}
                  alt="вιѕнσ"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="relative z-10 w-16 h-16 object-contain drop-shadow-[0_0_14px_rgba(192,38,211,0.55)]"
                />
              ) : (
                <svg
                  viewBox="0 0 128 128"
                  aria-hidden="true"
                  className="relative z-10 w-16 h-16 drop-shadow-[0_0_14px_rgba(192,38,211,0.55)]"
                  fill="none"
                >
                  <defs>
                    <radialGradient id="aboutPlanetSphere" cx="32%" cy="28%" r="72%">
                      <stop offset="0%" stopColor="#FFFFFF" />
                      <stop offset="18%" stopColor="#D8B4FE" />
                      <stop offset="48%" stopColor="#581C87" />
                      <stop offset="82%" stopColor="#0D0618" />
                      <stop offset="100%" stopColor="#C026D3" />
                    </radialGradient>
                    <linearGradient id="aboutPlanetRing" x1="0%" y1="70%" x2="100%" y2="25%">
                      <stop offset="0%" stopColor="#7C3AED" />
                      <stop offset="50%" stopColor="#E879F9" />
                      <stop offset="100%" stopColor="#F472B6" />
                    </linearGradient>
                  </defs>
                  <ellipse
                    cx="64"
                    cy="64"
                    rx="54"
                    ry="16"
                    transform="rotate(-22 64 64)"
                    stroke="url(#aboutPlanetRing)"
                    strokeWidth="6.5"
                    opacity="0.45"
                  />
                  <circle cx="64" cy="64" r="32" fill="url(#aboutPlanetSphere)" />
                  <path
                    d="M15 84 C36 92, 92 68, 113 44"
                    stroke="url(#aboutPlanetRing)"
                    strokeWidth="8.5"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </div>

            <h2 className="mt-3 text-[24px] leading-tight">
              <BrandWordmark />
            </h2>

            <span className="mt-1.5 px-3 py-0.5 rounded-full bg-fuchsia-500/12 border border-fuchsia-400/20 text-[#9333EA] dark:text-[#E879F9] text-[12px] font-bold">
              الإصدار 1.0.0
            </span>

            <p className="mt-2 text-[13.5px] leading-relaxed text-zinc-500 max-w-[280px] text-center">
              مساحتك العصرية للتواصل، مشاركة اللحظات، مقاطع Bishot، والمحادثات الفورية بتجربة سلسة وآمنة.
            </p>
          </section>

          {/* 2. Platform Highlights Card */}
          <div>
            <h3 className="px-2 mb-2 text-[12.5px] font-semibold text-zinc-500">
              ما يميّز{' '}
              <span dir="ltr" className="inline-block font-bold">
                вιѕнσ
              </span>
            </h3>
            <section className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs dark:shadow-none divide-y divide-zinc-200/70 dark:divide-white/[0.05] overflow-hidden transition-colors">
              {highlights.map((item) => (
                <div key={item.title} className="px-4 py-3.5 flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-[12px] bg-[#F4F4F8] border border-zinc-200/70 text-[#9333EA] dark:bg-white/[0.06] dark:border-white/[0.07] dark:text-[#E879F9] flex items-center justify-center shrink-0 mt-0.5">
                    {item.icon}
                  </div>
                  <div className="min-w-0 flex-1 text-right">
                    <h4 className="text-[14.5px] font-semibold text-[#09090B] dark:text-zinc-100 leading-snug">
                      {item.title}
                    </h4>
                    <p className="text-[12.5px] text-zinc-500 mt-0.5 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </section>
          </div>

          {/* 3. App Info Card */}
          <div>
            <h3 className="px-2 mb-2 text-[12.5px] font-semibold text-zinc-500">
              معلومات التطبيق
            </h3>
            <section className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs dark:shadow-none divide-y divide-zinc-200/70 dark:divide-white/[0.05] overflow-hidden transition-colors">
              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <span className="text-[14px] font-semibold text-[#09090B] dark:text-zinc-100">
                  الإصدار
                </span>
                <span
                  dir="ltr"
                  className="text-[13px] font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums"
                >
                  1.0.0
                </span>
              </div>

              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <span className="text-[14px] font-semibold text-[#09090B] dark:text-zinc-100">
                  حالة المنصة
                </span>
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]" />
                  <span>تعمل بكفاءة</span>
                </span>
              </div>

              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <span className="text-[14px] font-semibold text-[#09090B] dark:text-zinc-100 shrink-0">
                  الحقوق
                </span>
                <span className="text-[12.5px] font-medium text-zinc-500 dark:text-zinc-400 text-left">
                  © 2026{' '}
                  <span dir="ltr" className="inline-block font-semibold">
                    вιѕнσ
                  </span>{' '}
                  · جميع الحقوق محفوظة
                </span>
              </div>
            </section>
          </div>
        </main>
      </div>
    </AnimatedScreen>
  );
};

export default AboutAppScreen;
