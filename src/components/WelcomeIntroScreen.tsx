import React, { useEffect, useState, useRef, useCallback } from 'react';
import { BishoPlanetOrb } from './SplashScreen';
import { markWelcomeIntroSeen } from '../lib/welcomeIntro';

interface WelcomeIntroScreenProps {
  userId?: string | null;
  /** When true (Founder settings preview or ?intro=1), plays full animation without modifying user seen state */
  previewMode?: boolean;
  onFinish: () => void;
}

interface IntroPhrase {
  text: string;
  holdMs: number;
}

const INTRO_PHRASES: IntroPhrase[] = [
  { text: 'عالمٌ نقي.. لا وجود للتلوث العالمي', holdMs: 1600 },
  { text: 'مكانٌ آمنٌ لك.. ولبياناتك', holdMs: 1600 },
  { text: 'نخبرك بمن يحاول استغلالك.. بأدقّ الفحوصات', holdMs: 1850 },
  { text: 'لا نعرض ترندات أو مواد مسيئة', holdMs: 1600 },
  { text: 'تمتّع بالمزايا التجريبية، وترقّب أحدث التحديثات', holdMs: 1850 },
];

const PHRASE_ENTER_MS = 550;
const PHRASE_EXIT_MS = 400;
const FINALE_REVEAL_MS = 1100;
const FINALE_HOLD_MS = 1300;
const SCREEN_EXIT_MS = 600;

/**
 * Deterministic ultra-subtle pinpoint starfield so background feels deeply cosmic
 * without ever distracting from the planet or phrases.
 */
const SUBTLE_STARS: Array<{
  top: string;
  left: string;
  size: number;
  delay: string;
  duration: string;
}> = [
  { top: '11%', left: '16%', size: 1.5, delay: '0.2s', duration: '4.8s' },
  { top: '16%', left: '78%', size: 1.5, delay: '1.4s', duration: '5.2s' },
  { top: '23%', left: '34%', size: 1, delay: '2.1s', duration: '4.1s' },
  { top: '26%', left: '88%', size: 1.5, delay: '0.8s', duration: '5.6s' },
  { top: '31%', left: '10%', size: 1, delay: '3.0s', duration: '4.4s' },
  { top: '38%', left: '67%', size: 1, delay: '1.7s', duration: '5.0s' },
  { top: '44%', left: '22%', size: 1.5, delay: '0.5s', duration: '4.9s' },
  { top: '52%', left: '86%', size: 1, delay: '2.6s', duration: '4.3s' },
  { top: '61%', left: '14%', size: 1.5, delay: '1.1s', duration: '5.4s' },
  { top: '68%', left: '74%', size: 1, delay: '2.9s', duration: '4.6s' },
  { top: '75%', left: '29%', size: 1.5, delay: '0.4s', duration: '5.1s' },
  { top: '81%', left: '84%', size: 1.5, delay: '1.9s', duration: '4.7s' },
  { top: '86%', left: '48%', size: 1, delay: '2.4s', duration: '5.5s' },
  { top: '19%', left: '54%', size: 1, delay: '3.3s', duration: '4.2s' },
  { top: '72%', left: '9%', size: 1, delay: '0.9s', duration: '5.3s' },
  { top: '89%', left: '19%', size: 1.5, delay: '2.2s', duration: '4.5s' },
];

type IntroPhase = 'phrases' | 'finale' | 'exiting';
type PhraseStage = 'entering' | 'holding' | 'exiting';

export const WelcomeIntroScreen: React.FC<WelcomeIntroScreenProps> = ({
  userId = null,
  previewMode = false,
  onFinish,
}) => {
  const [phase, setPhase] = useState<IntroPhase>('phrases');
  const [phraseIndex, setPhraseIndex] = useState<number>(0);
  const [phraseStage, setPhraseStage] = useState<PhraseStage>('entering');

  const timersRef = useRef<number[]>([]);
  const finishedRef = useRef<boolean>(false);
  const hasPersistedSeenRef = useRef<boolean>(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const persistSeenOnce = useCallback(() => {
    if (previewMode || !userId || hasPersistedSeenRef.current) return;
    hasPersistedSeenRef.current = true;
    void markWelcomeIntroSeen(userId);
  }, [previewMode, userId]);

  const beginSmoothExit = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    clearAllTimers();

    // Persist seen flag on completion (never in preview mode)
    persistSeenOnce();

    setPhase('exiting');
    scheduleTimer(() => {
      onFinishRef.current();
    }, SCREEN_EXIT_MS);
  }, [clearAllTimers, persistSeenOnce, scheduleTimer]);

  // Only persist seen state AFTER the intro has actually been visibly displayed on screen
  // (never before display, and never in preview mode)
  useEffect(() => {
    if (previewMode || !userId) return;
    const displayedTimer = window.setTimeout(() => {
      persistSeenOnce();
    }, 1500);
    return () => window.clearTimeout(displayedTimer);
  }, [previewMode, userId, persistSeenOnce]);

  // Main choreographed timeline: 5 sequential phrases -> grand finale BISHO reveal -> smooth exit
  useEffect(() => {
    let cursor = 0;

    INTRO_PHRASES.forEach((phrase, idx) => {
      const startAt = cursor;
      const holdAt = startAt + PHRASE_ENTER_MS;
      const exitAt = holdAt + phrase.holdMs;

      if (idx > 0) {
        scheduleTimer(() => {
          setPhraseIndex(idx);
          setPhraseStage('entering');
        }, startAt);
      }

      scheduleTimer(() => {
        setPhraseStage('holding');
      }, holdAt);

      scheduleTimer(() => {
        setPhraseStage('exiting');
      }, exitAt);

      cursor = exitAt + PHRASE_EXIT_MS;
    });

    // Immediately after phrase 5 finishes exiting: Planet luminous purple surge + BISHO wordmark reveal
    scheduleTimer(() => {
      setPhase('finale');
    }, cursor);

    // Hold BISHO wordmark + planet for 1.3s after the 1.1s reveal completes, then exit smoothly
    const exitStartAt = cursor + FINALE_REVEAL_MS + FINALE_HOLD_MS;
    scheduleTimer(() => {
      beginSmoothExit();
    }, exitStartAt);

    return () => {
      clearAllTimers();
    };
  }, [beginSmoothExit, clearAllTimers, scheduleTimer]);

  const currentPhrase = INTRO_PHRASES[phraseIndex] || INTRO_PHRASES[0];
  const isExiting = phase === 'exiting';
  const isFinale = phase === 'finale';

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="مرحباً بك في BISHO"
      className={`fixed inset-0 z-[99999] bg-[#000000] flex flex-col items-center justify-center overflow-hidden select-none transition-[opacity,transform] duration-[600ms] ease-out will-change-[opacity,transform] ${
        isExiting
          ? 'opacity-0 scale-[1.03] pointer-events-none'
          : 'opacity-100 scale-100 pointer-events-auto'
      }`}
    >
      {/* Deep Black Cosmic Backdrop with Subtle Soft Purple Radial Aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] rounded-full bg-[radial-gradient(circle,rgba(124,58,237,0.18)_0%,rgba(88,28,135,0.09)_38%,rgba(0,0,0,0)_72%)] transition-all duration-[1100ms] ease-out ${
            isFinale ? 'scale-[1.22] opacity-100' : 'scale-100 opacity-85'
          }`}
        />

        {/* Ultra-subtle pinpoint twinkling stars */}
        {SUBTLE_STARS.map((star, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-purple-100/80 animate-bisho-intro-star"
            style={{
              top: star.top,
              left: star.left,
              width: `${star.size}px`,
              height: `${star.size}px`,
              animationDelay: star.delay,
              animationDuration: star.duration,
            }}
          />
        ))}
      </div>

      {/* Centerpiece Stack: Exact 3D Ringed Purple Planet + Phrases / Finale Wordmark */}
      <div className="relative z-10 flex flex-col items-center justify-center w-full max-w-md px-7">
        {/* Exact Planet Logo from SplashScreen (Floating + Soft Purple Breathing Glow + Finale Surge) */}
        <BishoPlanetOrb
          idPrefix="welcome-intro"
          isGlowSurge={isFinale}
          animateEntrance={true}
        />

        {/* Dynamic Lower Stage (Fixed height prevents any vertical jitter between phrases & wordmark) */}
        <div className="relative mt-7 w-full min-h-[124px] flex flex-col items-center justify-start">
          {/* STAGE A: Sequential 5 Arabic Phrases (BISHO wordmark remains completely hidden at opacity 0) */}
          <div
            className={`w-full flex flex-col items-center transition-opacity duration-300 ${
              phase === 'phrases' ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
            aria-live="polite"
          >
            {/* Phrase Text */}
            <div className="min-h-[58px] flex items-center justify-center text-center px-2">
              <p
                key={phraseIndex}
                className={`text-white font-semibold text-[19px] sm:text-[21px] leading-[1.65] tracking-normal bisho-intro-phrase-glow ${
                  phraseStage === 'exiting'
                    ? 'animate-bisho-intro-phrase-out'
                    : 'animate-bisho-intro-phrase-in'
                }`}
              >
                {currentPhrase.text}
              </p>
            </div>

            {/* Clean Minimal Luminous Ornament: Ultra-thin purple gradient line + tiny centered sparkling diamond */}
            <div
              aria-hidden="true"
              className="relative mt-4 w-44 flex items-center justify-center"
            >
              <div className="w-full h-[1px] bg-gradient-to-r from-transparent via-purple-400/60 to-transparent" />
              <svg
                viewBox="0 0 16 16"
                className="absolute w-2.5 h-2.5 text-purple-200 drop-shadow-[0_0_8px_rgba(216,180,254,0.9)] animate-bisho-intro-diamond"
                fill="currentColor"
              >
                <path d="M8 0.5L9.75 6.25L15.5 8L9.75 9.75L8 15.5L6.25 9.75L0.5 8L6.25 6.25L8 0.5Z" />
              </svg>
            </div>

            {/* Quiet Minimal Progress Dots (1–5) */}
            <div
              aria-hidden="true"
              className="mt-4 flex items-center justify-center gap-2"
            >
              {INTRO_PHRASES.map((_, idx) => {
                const isActive = idx === phraseIndex;
                const isPast = idx < phraseIndex;
                return (
                  <span
                    key={idx}
                    className={`rounded-full transition-all duration-500 ${
                      isActive
                        ? 'w-4 h-1 bg-purple-300/85 shadow-[0_0_8px_rgba(192,132,252,0.8)]'
                        : isPast
                        ? 'w-1 h-1 bg-purple-400/40'
                        : 'w-1 h-1 bg-white/15'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* STAGE B: Grand Finale BISHO Wordmark Reveal (Strictly opacity-0 until after Phrase 5 exits) */}
          <div
            dir="ltr"
            aria-hidden={!isFinale}
            className={`absolute inset-x-0 top-1 flex flex-col items-center justify-center ${
              isFinale ? 'pointer-events-auto' : 'opacity-0 pointer-events-none'
            }`}
          >
            {isFinale && (
              <div className="animate-bisho-intro-wordmark-reveal inline-flex items-baseline font-semibold text-[36px] sm:text-[38px] tracking-[0.22em] leading-none">
                <span className="text-white drop-shadow-[0_0_16px_rgba(255,255,255,0.28)]">
                  вιѕн
                </span>
                <span className="bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] bg-clip-text text-transparent drop-shadow-[0_0_20px_rgba(232,121,249,0.78)]">
                  σ
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default WelcomeIntroScreen;
