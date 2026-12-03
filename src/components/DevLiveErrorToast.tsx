import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import { useEva } from '../context/EvaContext';
import { useAuth } from '../context/AuthContext';
import {
  BISHO_DEV_LIVE_TOAST_EVENT,
  DevQaErrorEntry,
  checkIsDevAccount,
  getDevQaErrorLogs,
  getLiveErrorToastEnabled,
  subscribeDevQaErrorLogs,
} from '../lib/devQaSandbox';

export const DevLiveErrorToast: React.FC<{ isHidden?: boolean }> = ({
  isHidden = false,
}) => {
  const { currentUser, session: evaSession, openDevLab, isDevLabOpen } = useEva();
  const { session: authSession } = useAuth();

  const realSession = authSession || evaSession;
  const isDevAccount = checkIsDevAccount(currentUser, realSession);

  const [isToastSettingEnabled, setIsToastSettingEnabled] = useState<boolean>(() =>
    getLiveErrorToastEnabled(currentUser, realSession)
  );
  const [activeError, setActiveError] = useState<DevQaErrorEntry | null>(null);
  const lastSeenIdRef = useRef<string | null>(getDevQaErrorLogs()[0]?.id || null);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setIsToastSettingEnabled(getLiveErrorToastEnabled(currentUser, realSession));
  }, [currentUser, realSession]);

  useEffect(() => {
    if (!isDevAccount) return;
    const handleToggle = () => {
      setIsToastSettingEnabled(getLiveErrorToastEnabled(currentUser, realSession));
    };
    window.addEventListener(BISHO_DEV_LIVE_TOAST_EVENT, handleToggle);
    return () => {
      window.removeEventListener(BISHO_DEV_LIVE_TOAST_EVENT, handleToggle);
    };
  }, [isDevAccount, currentUser, realSession]);

  useEffect(() => {
    if (!isDevAccount) {
      setActiveError(null);
      return;
    }

    const unsubscribe = subscribeDevQaErrorLogs(() => {
      const latest = getDevQaErrorLogs()[0];
      if (!latest || latest.id === lastSeenIdRef.current) return;
      lastSeenIdRef.current = latest.id;

      if (
        !getLiveErrorToastEnabled(currentUser, realSession) ||
        isDevLabOpen ||
        isHidden
      ) {
        return;
      }

      setActiveError(latest);
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      hideTimerRef.current = window.setTimeout(() => {
        setActiveError(null);
        hideTimerRef.current = null;
      }, 4000);
    });

    return () => {
      unsubscribe();
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, [isDevAccount, currentUser, realSession, isDevLabOpen, isHidden]);

  // Strict Founder-only gate: regular users NEVER mount anything
  if (
    !isDevAccount ||
    !isToastSettingEnabled ||
    isDevLabOpen ||
    isHidden ||
    !activeError
  ) {
    return null;
  }

  return createPortal(
    <div
      dir="rtl"
      className="fixed top-[max(12px,env(safe-area-inset-top))] inset-x-0 z-[260] flex justify-center px-3 pointer-events-none"
    >
      <div className="pointer-events-auto max-w-[92vw] sm:max-w-md flex items-center gap-2 pl-2 pr-3 py-2 rounded-full bg-[#3A0D18]/88 backdrop-blur-xl border border-rose-400/40 text-white shadow-[0_10px_30px_rgba(225,29,72,0.38)]">
        <button
          type="button"
          onClick={() => {
            setActiveError(null);
            openDevLab('logs');
          }}
          className="flex items-center gap-2 min-w-0 text-right cursor-pointer active:scale-[0.98] transition-transform"
        >
          <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
          <span className="text-[12px] font-bold truncate">
            ⚠️ فشل في {activeError.operation} — اضغط للتفاصيل
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveError(null)}
          aria-label="إغلاق التنبيه"
          className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5 text-rose-200" />
        </button>
      </div>
    </div>,
    document.body
  );
};

export default DevLiveErrorToast;
