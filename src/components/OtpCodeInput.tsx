import React, { useRef, useEffect } from 'react';

interface OtpCodeInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  hasError?: boolean;
  autoFocus?: boolean;
}

const DIGIT_COUNT = 6;

const normalizeDigits = (raw: string): string =>
  raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');

export const OtpCodeInput: React.FC<OtpCodeInputProps> = ({
  value,
  onChange,
  onComplete,
  disabled = false,
  hasError = false,
  autoFocus = true,
}) => {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const lastCompletedRef = useRef<string>('');

  const digits = Array.from({ length: DIGIT_COUNT }, (_, idx) => value[idx] || '');

  useEffect(() => {
    if (autoFocus && !disabled) {
      const timer = setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [autoFocus, disabled]);

  const prevLengthRef = useRef<number>(value.length);

  useEffect(() => {
    if (value.length < DIGIT_COUNT) {
      lastCompletedRef.current = '';
    }
    if (prevLengthRef.current > 0 && value.length === 0 && !disabled) {
      inputRefs.current[0]?.focus();
    }
    prevLengthRef.current = value.length;
  }, [value, disabled]);

  const emitChange = (nextCode: string) => {
    const clean = normalizeDigits(nextCode).slice(0, DIGIT_COUNT);
    onChange(clean);
    if (clean.length === DIGIT_COUNT && onComplete && lastCompletedRef.current !== clean) {
      lastCompletedRef.current = clean;
      onComplete(clean);
    }
  };

  const handleDigitChange = (index: number, rawInput: string) => {
    if (disabled) return;
    const clean = normalizeDigits(rawInput);

    // Handle multi-digit autofill or fast paste into a single box
    if (clean.length > 1) {
      const pasted = clean.slice(0, DIGIT_COUNT);
      emitChange(pasted);
      const focusIndex = Math.min(pasted.length, DIGIT_COUNT - 1);
      inputRefs.current[focusIndex]?.focus();
      return;
    }

    const nextDigits = [...digits];
    nextDigits[index] = clean;
    const joined = nextDigits.join('');
    emitChange(joined);

    if (clean && index < DIGIT_COUNT - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (e.key === 'Backspace') {
      e.preventDefault();
      const nextDigits = [...digits];
      if (nextDigits[index]) {
        nextDigits[index] = '';
        emitChange(nextDigits.join(''));
      } else if (index > 0) {
        nextDigits[index - 1] = '';
        emitChange(nextDigits.join(''));
        inputRefs.current[index - 1]?.focus();
      }
      return;
    }

    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < DIGIT_COUNT - 1) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    e.preventDefault();
    const pasted = normalizeDigits(e.clipboardData.getData('text')).slice(0, DIGIT_COUNT);
    if (!pasted) return;
    emitChange(pasted);
    const focusIndex = Math.min(pasted.length, DIGIT_COUNT - 1);
    inputRefs.current[focusIndex]?.focus();
  };

  return (
    <div dir="ltr" className="w-full grid grid-cols-6 gap-2 sm:gap-2.5">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputRefs.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={1}
          value={digit}
          disabled={disabled}
          aria-label={`الرقم ${idx + 1} من رمز التحقق`}
          onChange={(e) => handleDigitChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.currentTarget.select()}
          className={`h-14 w-full rounded-2xl bg-[#0b0b0f] text-center text-xl font-bold font-mono text-white transition-all duration-150 outline-none disabled:opacity-50 ${
            hasError
              ? 'border border-rose-500/70 focus:border-rose-400 focus:shadow-[0_0_20px_-6px_rgba(244,63,94,0.45)]'
              : digit
              ? 'border border-fuchsia-400/50 bg-[#101016] focus:border-fuchsia-400 focus:shadow-[0_0_24px_-6px_rgba(192,38,211,0.55)]'
              : 'border border-white/[0.09] focus:border-fuchsia-400/70 focus:bg-[#101016] focus:shadow-[0_0_24px_-6px_rgba(192,38,211,0.5)]'
          }`}
        />
      ))}
    </div>
  );
};
