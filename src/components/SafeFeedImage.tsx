import React, { useState, useRef, useLayoutEffect, useEffect, useCallback } from 'react';
import { RefreshCw } from 'lucide-react';

export interface SafeFeedImageProps {
  src: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  eager?: boolean;
  compact?: boolean;
}

const buildCacheBustedUrl = (rawUrl: string, attempt: number): string => {
  if (!rawUrl || attempt <= 0) return rawUrl;
  if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return rawUrl;
  const separator = rawUrl.includes('?') ? '&' : '?';
  return `${rawUrl}${separator}_img_retry=${attempt}_${Date.now()}`;
};

/**
 * Bulletproof feed & profile image component:
 * - Immediately reveals already-cached images in useLayoutEffect (never trapped at opacity-0).
 * - Includes a 350ms visibility failsafe so slow/edge browser events never leave a blank grey box.
 * - Automatically retries once with a cache-busting parameter on transient network failure.
 * - Falls back to a clean, tappable "إعادة تحميل الصورة" overlay instead of an eternal blank box.
 */
export const SafeFeedImage: React.FC<SafeFeedImageProps> = React.memo(
  ({
    src,
    alt,
    className = '',
    containerClassName = 'relative w-full h-full flex items-center justify-center',
    eager = false,
    compact = false,
  }) => {
    const imgRef = useRef<HTMLImageElement | null>(null);
    const [retryAttempt, setRetryAttempt] = useState(0);
    const [resolvedSrc, setResolvedSrc] = useState(src);
    const [isVisible, setIsVisible] = useState(false);
    const [hasFailed, setHasFailed] = useState(false);

    // Reset state cleanly when upstream src changes
    useLayoutEffect(() => {
      setRetryAttempt(0);
      setResolvedSrc(src);
      setHasFailed(false);

      const el = imgRef.current;
      if (el && el.complete && el.naturalWidth > 0) {
        setIsVisible(true);
      } else {
        setIsVisible(false);
      }
    }, [src]);

    // Check synchronously after every src/retry commit + 350ms visibility failsafe
    useLayoutEffect(() => {
      const el = imgRef.current;
      if (el && el.complete && el.naturalWidth > 0) {
        setIsVisible(true);
        setHasFailed(false);
      }
    }, [resolvedSrc]);

    useEffect(() => {
      if (isVisible || hasFailed) return;
      const failsafeTimer = window.setTimeout(() => {
        setIsVisible(true);
      }, 350);
      return () => window.clearTimeout(failsafeTimer);
    }, [resolvedSrc, isVisible, hasFailed]);

    const handleLoad = useCallback(() => {
      setHasFailed(false);
      setIsVisible(true);
    }, []);

    const handleError = useCallback(() => {
      // Automatically retry once with a cache-busting query param on brief network hiccups
      if (retryAttempt === 0 && src && !src.startsWith('data:') && !src.startsWith('blob:')) {
        const nextAttempt = 1;
        setRetryAttempt(nextAttempt);
        setHasFailed(false);
        setResolvedSrc(buildCacheBustedUrl(src, nextAttempt));
        return;
      }
      setHasFailed(true);
      setIsVisible(true);
    }, [retryAttempt, src]);

    const handleManualRetry = useCallback(
      (e: React.MouseEvent) => {
        e.stopPropagation();
        const nextAttempt = retryAttempt + 1;
        setRetryAttempt(nextAttempt);
        setHasFailed(false);
        setIsVisible(false);
        setResolvedSrc(buildCacheBustedUrl(src, nextAttempt));
      },
      [retryAttempt, src]
    );

    return (
      <div className={containerClassName}>
        {!hasFailed && (
          <img
            ref={imgRef}
            src={resolvedSrc}
            alt={alt}
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            {...(eager ? ({ fetchPriority: 'high' } as any) : {})}
            referrerPolicy="no-referrer"
            onLoad={handleLoad}
            onError={handleError}
            className={`${className} transition-opacity duration-200 ${
              isVisible ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}

        {hasFailed && (
          <div
            className={`w-full ${
              compact ? 'h-full min-h-[96px] p-2' : 'min-h-[240px] p-6'
            } flex flex-col items-center justify-center bg-[#F4F4F8] dark:bg-[#111116] text-center`}
          >
            <button
              type="button"
              onClick={handleManualRetry}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-white/95 dark:bg-white/[0.08] hover:bg-zinc-100 dark:hover:bg-white/[0.14] border border-zinc-200/80 dark:border-white/[0.12] text-[#09090B] dark:text-zinc-100 font-medium shadow-sm active:scale-95 transition-all cursor-pointer ${
                compact ? 'px-2.5 py-1.5 text-[10.5px]' : 'px-4 py-2 text-[12.5px]'
              }`}
            >
              <RefreshCw className={compact ? 'w-3 h-3 text-fuchsia-500' : 'w-3.5 h-3.5 text-fuchsia-500'} />
              <span>إعادة تحميل الصورة</span>
            </button>
          </div>
        )}
      </div>
    );
  }
);

SafeFeedImage.displayName = 'SafeFeedImage';
export default SafeFeedImage;
