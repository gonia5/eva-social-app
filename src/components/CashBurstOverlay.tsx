import React, { useState, useEffect, useRef } from 'react';

export const triggerCashBurst = (wave: 1 | 2) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('eva_trigger_cash_burst', { detail: { wave } }));
  }
};

export const fadeoutCashBurst = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('eva_fadeout_cash_burst'));
  }
};

// Backward-compatible alias for any existing caller
export const triggerMoneyRainEffect = () => {
  triggerCashBurst(1);
};

interface BanknoteData {
  id: string;
  left: number; // percentage (4% to 92%)
  xShift: number; // px horizontal drift (-35 to +35)
  delay: number; // seconds
  duration: number; // seconds (2.0s to 3.2s)
  initialRotZ: number; // degrees (-45 to 45)
  rotYAmount: number; // degrees
  scale: number;
}

interface SparkleData {
  id: string;
  left: number; // percentage (8% to 88%)
  xShift: number; // px horizontal drift
  delay: number; // seconds
  duration: number; // seconds (1.6s to 2.4s)
  scale: number;
}

export const CashBurstOverlay: React.FC = React.memo(() => {
  const [banknotes, setBanknotes] = useState<BanknoteData[]>([]);
  const [sparkles, setSparkles] = useState<SparkleData[]>([]);
  const [isFadingOut, setIsFadingOut] = useState<boolean>(false);
  const fadeoutTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const handleBurst = (e: Event) => {
      const customEvent = e as CustomEvent<{ wave: 1 | 2 }>;
      const wave = customEvent.detail?.wave || 1;

      setIsFadingOut(false);
      if (fadeoutTimerRef.current) {
        clearTimeout(fadeoutTimerRef.current);
      }

      if (wave === 1) {
        // Wave 1 (at 1.45s): 10 stylized mini banknotes bursting outward and fluttering down
        const newBills: BanknoteData[] = Array.from({ length: 10 }, (_, i) => ({
          id: `w1-${Date.now()}-${i}`,
          left: 8 + i * 9, // Distributed evenly: 8% to 89%
          xShift: (i % 2 === 0 ? 1 : -1) * (15 + (i % 4) * 8),
          delay: (i % 3) * 0.06, // 0ms to 120ms
          duration: 2.2 + (i % 3) * 0.3,
          initialRotZ: ((i * 37) % 70) - 35,
          rotYAmount: 360 + (i % 3) * 180,
          scale: 0.9 + (i % 4) * 0.1,
        }));

        setBanknotes(newBills);
        setSparkles([]);
      } else if (wave === 2) {
        // Wave 2 (at 2.75s): 16 fluttering mini banknotes + 12 glowing golden sparkle particles
        const newBills: BanknoteData[] = Array.from({ length: 16 }, (_, i) => ({
          id: `w2-${Date.now()}-${i}`,
          left: 5 + i * 5.8, // Distributed 5% to 92%
          xShift: (i % 2 === 0 ? 1 : -1) * (20 + (i % 5) * 6),
          delay: (i % 5) * 0.07, // Staggered delays: 0ms to 280ms
          duration: 2.4 + (i % 3) * 0.3,
          initialRotZ: ((i * 43) % 90) - 45,
          rotYAmount: 540 + (i % 2) * 180,
          scale: 0.95 + (i % 3) * 0.15,
        }));

        const newSparkles: SparkleData[] = Array.from({ length: 12 }, (_, i) => ({
          id: `sp-${Date.now()}-${i}`,
          left: 10 + i * 7.2,
          xShift: (i % 2 === 0 ? -1 : 1) * (12 + (i % 3) * 10),
          delay: (i % 4) * 0.08,
          duration: 1.8 + (i % 3) * 0.25,
          scale: 0.8 + (i % 3) * 0.3,
        }));

        setBanknotes((prev) => [...prev.slice(-6), ...newBills]);
        setSparkles(newSparkles);
      }
    };

    const handleFadeout = () => {
      setIsFadingOut(true);
      if (fadeoutTimerRef.current) {
        clearTimeout(fadeoutTimerRef.current);
      }
      fadeoutTimerRef.current = setTimeout(() => {
        setBanknotes([]);
        setSparkles([]);
        setIsFadingOut(false);
      }, 600);
    };

    window.addEventListener('eva_trigger_cash_burst', handleBurst);
    window.addEventListener('eva_fadeout_cash_burst', handleFadeout);

    return () => {
      window.removeEventListener('eva_trigger_cash_burst', handleBurst);
      window.removeEventListener('eva_fadeout_cash_burst', handleFadeout);
      if (fadeoutTimerRef.current) {
        clearTimeout(fadeoutTimerRef.current);
      }
    };
  }, []);

  if (banknotes.length === 0 && sparkles.length === 0) return null;

  return (
    <div
      className={`fixed inset-0 pointer-events-none z-[9999] overflow-hidden select-none transition-opacity duration-600 ${
        isFadingOut ? 'opacity-0' : 'opacity-100'
      }`}
      aria-hidden="true"
    >
      <style>{`
        @keyframes flutterDown3D {
          0% {
            transform: translate3d(0, -6vh, 0) rotateX(0deg) rotateY(0deg) rotateZ(var(--rot-z));
            opacity: 0;
          }
          10% {
            opacity: 1;
          }
          85% {
            opacity: 1;
          }
          100% {
            transform: translate3d(var(--x-shift), 108vh, 0) rotateX(720deg) rotateY(var(--rot-y)) rotateZ(calc(var(--rot-z) + 120deg));
            opacity: 0;
          }
        }

        @keyframes sparkleFall {
          0% {
            transform: translate3d(0, -5vh, 0) scale(0.5);
            opacity: 0;
          }
          15% {
            opacity: 1;
            transform: translate3d(calc(var(--x-shift) * 0.3), 15vh, 0) scale(1.2);
          }
          80% {
            opacity: 0.9;
          }
          100% {
            transform: translate3d(var(--x-shift), 105vh, 0) scale(0.4);
            opacity: 0;
          }
        }
      `}</style>

      {/* Mini 3D Fluttering Banknotes */}
      {banknotes.map((bill) => (
        <div
          key={bill.id}
          className="absolute will-change-transform pointer-events-none"
          style={
            {
              left: `${bill.left}%`,
              top: 0,
              '--x-shift': `${bill.xShift}px`,
              '--rot-z': `${bill.initialRotZ}deg`,
              '--rot-y': `${bill.rotYAmount}deg`,
              animation: `flutterDown3D ${bill.duration}s cubic-bezier(0.25, 0.46, 0.45, 0.94) ${bill.delay}s forwards`,
              transform: `scale(${bill.scale})`,
            } as React.CSSProperties
          }
        >
          {/* Stylized Telegram-style $100 Mini Banknote */}
          <div className="w-10 h-5 rounded-[3px] bg-gradient-to-r from-emerald-800 via-emerald-600 to-teal-700 border border-emerald-300/60 flex items-center justify-between px-1 shadow-[0_4px_10px_rgba(0,0,0,0.35)] select-none">
            <span className="text-[6.5px] font-mono font-bold text-emerald-200 leading-none">
              $100
            </span>
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-950/70 border border-emerald-400/40 flex items-center justify-center">
              <span className="text-[5px] text-emerald-300 font-serif">★</span>
            </div>
            <span className="text-[6.5px] font-mono font-bold text-emerald-200 leading-none">
              $100
            </span>
          </div>
        </div>
      ))}

      {/* Wave 2 Golden Sparkle Particles */}
      {sparkles.map((sp) => (
        <div
          key={sp.id}
          className="absolute will-change-transform pointer-events-none"
          style={
            {
              left: `${sp.left}%`,
              top: 0,
              '--x-shift': `${sp.xShift}px`,
              animation: `sparkleFall ${sp.duration}s ease-in-out ${sp.delay}s forwards`,
              transform: `scale(${sp.scale})`,
            } as React.CSSProperties
          }
        >
          <div className="w-2 h-2 rounded-full bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.9)] animate-pulse" />
        </div>
      ))}
    </div>
  );
});

CashBurstOverlay.displayName = 'CashBurstOverlay';
