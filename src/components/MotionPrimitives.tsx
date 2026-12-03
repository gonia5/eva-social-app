import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type ScreenTransitionDirection = 'tab' | 'push' | 'pop';

/**
 * Delays unmounting of a modal/sheet so its GPU-accelerated exit animation
 * completes smoothly before removal from the DOM. Always cleans up timers on
 * re-open or unmount to guarantee zero stale timers and zero memory leaks.
 */
export function useDelayedUnmount(
  isOpen: boolean,
  exitDurationMs: number
): { shouldRender: boolean; isClosing: boolean } {
  const [shouldRender, setShouldRender] = useState<boolean>(isOpen);
  const [isClosing, setIsClosing] = useState<boolean>(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (isOpen) {
      setShouldRender(true);
      setIsClosing(false);
      return;
    }

    if (shouldRender) {
      setIsClosing(true);
      const safeDuration =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
          ? 16
          : exitDurationMs;

      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setShouldRender(false);
        setIsClosing(false);
      }, safeDuration);
    }

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isOpen, exitDurationMs, shouldRender]);

  // Final safety cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  return { shouldRender, isClosing };
}

export interface AnimatedSheetProps {
  isOpen: boolean;
  onClose?: () => void;
  children: React.ReactNode;
  /** Default z-[120] strictly above Bottom Navigation Bar */
  zIndexClass?: string;
  /** Render via document.body portal (true) or inline absolute overlay (false, e.g., inside StoryViewer) */
  portal?: boolean;
  dir?: 'rtl' | 'ltr' | 'auto';
  ariaLabel?: string;
  /** Extra classes for the outer overlay wrapper */
  containerClassName?: string;
  /** Extra classes for the dark backdrop */
  backdropClassName?: string;
  /** Extra classes for the sliding sheet panel */
  panelClassName?: string;
  /** Optional drag-to-dismiss vertical offset (px) */
  dragOffsetY?: number;
  onTouchStart?: React.TouchEventHandler<HTMLDivElement>;
  onTouchMove?: React.TouchEventHandler<HTMLDivElement>;
  onTouchEnd?: React.TouchEventHandler<HTMLDivElement>;
  onTouchCancel?: React.TouchEventHandler<HTMLDivElement>;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
  lockBodyScroll?: boolean;
  stopPropagationOnBackdrop?: boolean;
}

export const AnimatedSheet: React.FC<AnimatedSheetProps> = ({
  isOpen,
  onClose,
  children,
  zIndexClass = 'z-[120]',
  portal = true,
  dir = 'rtl',
  ariaLabel,
  containerClassName = '',
  backdropClassName = 'bg-black/60 backdrop-blur-[2px]',
  panelClassName = '',
  dragOffsetY = 0,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
  closeOnBackdropClick = true,
  closeOnEscape = true,
  lockBodyScroll = false,
  stopPropagationOnBackdrop = false,
}) => {
  const { shouldRender, isClosing } = useDelayedUnmount(isOpen, 200);

  useEffect(() => {
    if (!shouldRender || !closeOnEscape || !onClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shouldRender, closeOnEscape, onClose]);

  useEffect(() => {
    if (!shouldRender || !lockBodyScroll || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [shouldRender, lockBodyScroll]);

  if (!shouldRender) return null;

  const isDragging = !isClosing && dragOffsetY > 0;
  const panelStyle: React.CSSProperties | undefined = isDragging
    ? {
        transform: `translate3d(0, ${dragOffsetY}px, 0)`,
        animation: 'none',
        transition: 'none',
      }
    : undefined;

  const sheetNode = (
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      onClick={
        stopPropagationOnBackdrop
          ? (e) => {
              e.stopPropagation();
              if (closeOnBackdropClick && !isClosing) onClose?.();
            }
          : undefined
      }
      className={`${portal ? 'fixed' : 'absolute'} inset-0 ${zIndexClass} flex flex-col justify-end select-none font-sans ${containerClassName}`}
    >
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={(e) => {
          if (stopPropagationOnBackdrop) e.stopPropagation();
          if (closeOnBackdropClick && !isClosing) onClose?.();
        }}
        className={`absolute inset-0 ${backdropClassName} ${
          isClosing ? 'bisho-backdrop-out' : 'bisho-backdrop-in'
        }`}
      />

      {/* Sliding Sheet Panel */}
      <div
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchCancel}
        style={panelStyle}
        className={`relative z-10 ${
          isClosing ? 'bisho-sheet-out' : isDragging ? '' : 'bisho-sheet-in'
        } ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  );

  if (portal && typeof document !== 'undefined') {
    return createPortal(sheetNode, document.body);
  }
  return sheetNode;
};

export interface AnimatedModalProps {
  isOpen: boolean;
  onClose?: () => void;
  children: React.ReactNode;
  zIndexClass?: string;
  portal?: boolean;
  dir?: 'rtl' | 'ltr' | 'auto';
  ariaLabel?: string;
  /** 'dialog' for centered popups with backdrop, 'fullscreen' for full-viewport modal screens */
  variant?: 'dialog' | 'fullscreen';
  containerClassName?: string;
  backdropClassName?: string;
  panelClassName?: string;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
}

export const AnimatedModal: React.FC<AnimatedModalProps> = ({
  isOpen,
  onClose,
  children,
  zIndexClass = 'z-[130]',
  portal = true,
  dir = 'rtl',
  ariaLabel,
  variant = 'dialog',
  containerClassName = '',
  backdropClassName = 'bg-black/65 backdrop-blur-sm',
  panelClassName = '',
  closeOnBackdropClick = true,
  closeOnEscape = true,
}) => {
  const { shouldRender, isClosing } = useDelayedUnmount(isOpen, 170);

  useEffect(() => {
    if (!shouldRender || !closeOnEscape || !onClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shouldRender, closeOnEscape, onClose]);

  if (!shouldRender) return null;

  const modalNode =
    variant === 'fullscreen' ? (
      <div
        dir={dir}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        className={`fixed inset-0 ${zIndexClass} ${
          isClosing ? 'bisho-modal-out' : 'bisho-modal-in'
        } ${panelClassName} ${containerClassName}`}
      >
        {children}
      </div>
    ) : (
      <div
        dir={dir}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-4 ${containerClassName}`}
      >
        <div
          aria-hidden="true"
          onClick={() => {
            if (closeOnBackdropClick && !isClosing) onClose?.();
          }}
          className={`absolute inset-0 ${backdropClassName} ${
            isClosing ? 'bisho-backdrop-out' : 'bisho-backdrop-in'
          }`}
        />
        <div
          onClick={(e) => e.stopPropagation()}
          className={`relative z-10 ${
            isClosing ? 'bisho-modal-out' : 'bisho-modal-in'
          } ${panelClassName}`}
        >
          {children}
        </div>
      </div>
    );

  if (portal && typeof document !== 'undefined') {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};

export interface AnimatedScreenProps {
  transitionKey: string | number;
  direction?: ScreenTransitionDirection;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * Lightweight 60fps screen transition wrapper for tabs (`tab`) and navStack
 * sub-screens (`push` / `pop`). Uses strictly GPU-composited `transform` and
 * `opacity` keyframes with zero layout reflow.
 */
export const AnimatedScreen: React.FC<AnimatedScreenProps> = ({
  transitionKey,
  direction = 'tab',
  className = 'w-full h-full',
  style,
  children,
}) => {
  const animClass =
    direction === 'push'
      ? 'bisho-push-enter'
      : direction === 'pop'
      ? 'bisho-pop-enter'
      : 'bisho-tab-enter';

  return (
    <div key={transitionKey} style={style} className={`${animClass} ${className}`}>
      {children}
    </div>
  );
};
