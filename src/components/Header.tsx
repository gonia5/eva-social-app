import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useEva } from '../context/EvaContext';
import { useAppSync } from '../context/AppSyncContext';
import { Bell, Shield, Sparkles, User } from 'lucide-react';
import { NotificationsModal } from './NotificationsModal';
import { getAvatarOrDefault, DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';
import { useEvaProfile } from '../context/EvaProfileContext';

const HeaderComponent: React.FC = () => {
  const {
    currentUser,
    markNotificationsAsRead,
    setIsAdminConsoleOpen,
    setIsAuthModalOpen,
    setAuthPromptMessage,
    requireAuth,
    activeTab,
    setActiveTab,
    setViewedProfileId,
  } = useEva();

  const {
    unreadNotificationsCount,
    lastNotificationEventAt,
    resetUnreadNotifications,
  } = useAppSync();

  const {
    evaName,
    evaAvatar,
    hasCustomEvaAvatar,
    isOfficialEvaAccount,
  } = useEvaProfile();
  const [rinAvatarFailed, setRinAvatarFailed] = useState(false);

  const [isNotificationsModalOpen, setIsNotificationsModalOpen] = useState(false);
  const unreadCount = unreadNotificationsCount;
  const [isBellRinging, setIsBellRinging] = useState<boolean>(false);
  const [bellSwingKey, setBellSwingKey] = useState<number>(0);
  const bellSwingTimerRef = useRef<number | null>(null);
  const [isHeaderVisible, setIsHeaderVisible] = useState<boolean>(true);
  const lastScrollYRef = useRef<number>(0);
  const scrollRafRef = useRef<number | null>(null);
  const isOverlayOpenRef = useRef<boolean>(false);

  const showRinHeaderButton = activeTab === 'chat' && !isOfficialEvaAccount;
  const rinDisplayName =
    evaName && evaName.trim() && evaName.trim().toUpperCase() !== 'EVA AI'
      ? evaName.trim()
      : 'رين';

  useEffect(() => {
    setRinAvatarFailed(false);
  }, [evaAvatar]);

  const handleOpenRinChat = useCallback(() => {
    if (!requireAuth('سجّل دخولك للتحدث مع رين')) return;
    window.dispatchEvent(new CustomEvent('bisho:open-rin-chat'));
  }, [requireAuth]);

  // Keep header visible whenever notifications overlay is open
  useEffect(() => {
    const overlayOpen = isNotificationsModalOpen;
    isOverlayOpenRef.current = overlayOpen;
    if (overlayOpen) {
      setIsHeaderVisible(true);
    }
  }, [isNotificationsModalOpen]);

  // Reset smart header visibility when switching tabs
  useEffect(() => {
    setIsHeaderVisible(true);
    const activeScrollEl =
      activeTab === 'chat'
        ? document.getElementById('eva-messages-scroll-container')
        : document.getElementById('eva-feed-scroll-container');
    lastScrollYRef.current = Math.max(0, activeScrollEl ? activeScrollEl.scrollTop : 0);
  }, [activeTab]);

  // Ultra-Smooth 60/120fps Smart Header Tracking (Ref-based 8px threshold + rAF + passive listener)
  useEffect(() => {
    const SCROLL_THRESHOLD = 8;
    const TOP_SAFE_ZONE = 10;
    const HIDE_START_OFFSET = 48;
    const targetContainerId =
      activeTab === 'chat' ? 'eva-messages-scroll-container' : 'eva-feed-scroll-container';

    let attachedScrollEl: HTMLElement | null = null;
    const mainEl = document.querySelector('main');
    let pendingTarget: EventTarget | null = null;

    const processScroll = () => {
      scrollRafRef.current = null;

      if (isOverlayOpenRef.current) {
        setIsHeaderVisible((prev) => (prev ? prev : true));
        return;
      }

      const activeEl = attachedScrollEl || document.getElementById(targetContainerId);
      let rawScrollY = 0;

      if (pendingTarget && pendingTarget instanceof HTMLElement) {
        rawScrollY = pendingTarget.scrollTop;
      } else if (activeEl && activeEl.scrollTop > 0) {
        rawScrollY = activeEl.scrollTop;
      } else if (mainEl && mainEl.scrollTop > 0) {
        rawScrollY = mainEl.scrollTop;
      } else {
        rawScrollY = window.scrollY || 0;
      }

      // Ignore negative iOS overscroll bounce and always reveal header near the top
      if (rawScrollY <= TOP_SAFE_ZONE) {
        lastScrollYRef.current = Math.max(0, rawScrollY);
        setIsHeaderVisible((prev) => (prev ? prev : true));
        return;
      }

      const currentScrollY = rawScrollY;
      const delta = currentScrollY - lastScrollYRef.current;

      // Ignore micro-jitter until cumulative delta exceeds 8px threshold
      if (Math.abs(delta) < SCROLL_THRESHOLD) {
        return;
      }

      if (delta > 0 && currentScrollY > HIDE_START_OFFSET) {
        // Scrolling DOWN -> slide header smoothly out of view
        setIsHeaderVisible((prev) => (prev ? false : prev));
      } else if (delta < 0) {
        // Scrolling UP -> immediately slide header smoothly back into view
        setIsHeaderVisible((prev) => (prev ? prev : true));
      }

      lastScrollYRef.current = currentScrollY;
    };

    const handleScroll = (e: Event) => {
      pendingTarget = e.currentTarget;
      if (scrollRafRef.current !== null) return;
      scrollRafRef.current = requestAnimationFrame(processScroll);
    };

    const bindActiveContainer = () => {
      const containerEl = document.getElementById(targetContainerId);
      if (containerEl && containerEl !== attachedScrollEl) {
        if (attachedScrollEl) {
          attachedScrollEl.removeEventListener('scroll', handleScroll);
        }
        attachedScrollEl = containerEl;
        lastScrollYRef.current = Math.max(0, containerEl.scrollTop);
        containerEl.addEventListener('scroll', handleScroll, { passive: true });
      }
    };

    bindActiveContainer();

    if (mainEl) {
      mainEl.addEventListener('scroll', handleScroll, { passive: true });
    }
    window.addEventListener('scroll', handleScroll, { passive: true });

    // Re-bind automatically if active tab scroll container mounts after Header
    const observer =
      !attachedScrollEl && typeof MutationObserver !== 'undefined'
        ? new MutationObserver((_mutations, obs) => {
            bindActiveContainer();
            if (attachedScrollEl) obs.disconnect();
          })
        : null;

    if (observer && mainEl) {
      observer.observe(mainEl, { childList: true, subtree: true });
    }

    return () => {
      if (observer) observer.disconnect();
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      if (attachedScrollEl) {
        attachedScrollEl.removeEventListener('scroll', handleScroll);
      }
      if (mainEl) {
        mainEl.removeEventListener('scroll', handleScroll);
      }
      window.removeEventListener('scroll', handleScroll);
    };
  }, [activeTab]);

  const triggerBellSwing = useCallback(() => {
    if (bellSwingTimerRef.current !== null) {
      window.clearTimeout(bellSwingTimerRef.current);
      bellSwingTimerRef.current = null;
    }
    setBellSwingKey((prev) => prev + 1);
    setIsBellRinging(true);
    bellSwingTimerRef.current = window.setTimeout(() => {
      setIsBellRinging(false);
      bellSwingTimerRef.current = null;
    }, 700);
  }, []);

  useEffect(() => {
    return () => {
      if (bellSwingTimerRef.current !== null) {
        window.clearTimeout(bellSwingTimerRef.current);
        bellSwingTimerRef.current = null;
      }
    };
  }, []);

  // Trigger signature bell swing animation whenever unified AppSync receives a live notification
  useEffect(() => {
    if (lastNotificationEventAt > 0) {
      triggerBellSwing();
    }
  }, [lastNotificationEventAt, triggerBellSwing]);

  // 3. Mark as Read on Open
  const handleOpenNotifications = useCallback(() => {
    if (!requireAuth('سجّل دخولك لعرض إشعاراتك')) return;
    resetUnreadNotifications();
    if (markNotificationsAsRead) markNotificationsAsRead();
    setIsNotificationsModalOpen(true);
  }, [requireAuth, markNotificationsAsRead, resetUnreadNotifications]);

  const handleCloseNotifications = useCallback(() => {
    setIsNotificationsModalOpen(false);
  }, []);

  return (
    <>
      <header
        className={`fixed top-0 left-0 w-full z-40 bg-transparent backdrop-blur-none border-none shadow-none pt-[env(safe-area-inset-top,0px)] shrink-0 gpu-layer will-change-transform transition-transform duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isHeaderVisible ? 'translate-y-0 pointer-events-auto' : '-translate-y-full pointer-events-none'
        }`}
      >
        <div className="max-w-2xl lg:max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-3 relative">
          
          {/* ================= TOP RIGHT CORNER (RTL START): NOTIFICATIONS BELL / RIN AI BUTTON (40x40) ================= */}
          <div className="relative w-10 h-10 flex items-center justify-center shrink-0">
            {/* Rin AI Button — Visible on Chats Tab */}
            <button
              type="button"
              onClick={handleOpenRinChat}
              aria-label={`المساعد الذكي ${rinDisplayName}`}
              title={`تحدث مع ${rinDisplayName}`}
              aria-hidden={!showRinHeaderButton}
              tabIndex={showRinHeaderButton ? 0 : -1}
              className={`absolute inset-0 w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/70 ${
                showRinHeaderButton
                  ? 'opacity-100 scale-100 pointer-events-auto cursor-pointer active:scale-90'
                  : 'opacity-0 scale-90 pointer-events-none'
              }`}
            >
              {hasCustomEvaAvatar && !rinAvatarFailed ? (
                <img
                  src={evaAvatar}
                  alt={rinDisplayName}
                  referrerPolicy="no-referrer"
                  onError={() => setRinAvatarFailed(true)}
                  className="w-full h-full rounded-full object-cover ring-[1.5px] ring-purple-500/80"
                />
              ) : (
                <span className="w-full h-full rounded-full bg-gradient-to-tr from-[#6366F1] via-[#A855F7] to-[#D946EF] ring-[1.5px] ring-purple-500/80 flex items-center justify-center">
                  <Sparkles className="w-4 h-4 text-white" />
                </span>
              )}
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-[1px] text-[8px] font-bold tracking-wide text-white bg-purple-600 rounded-full border-[1.5px] border-white dark:border-black leading-none pointer-events-none">
                AI
              </span>
            </button>

            {/* Notifications Bell Button — Visible on Home & Other Tabs */}
            <button
              type="button"
              onClick={handleOpenNotifications}
              aria-hidden={showRinHeaderButton}
              tabIndex={!showRinHeaderButton ? 0 : -1}
              className={`absolute inset-0 w-10 h-10 rounded-full flex items-center justify-center transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C026D3]/60 ${
                !showRinHeaderButton
                  ? 'opacity-100 scale-100 pointer-events-auto cursor-pointer active:scale-90'
                  : 'opacity-0 scale-90 pointer-events-none'
              } ${
                isNotificationsModalOpen
                  ? 'bg-fuchsia-500/12 hover:bg-fuchsia-500/16 border border-fuchsia-400/50 text-[#09090B] shadow-[0_0_16px_rgba(192,38,211,0.22)] dark:bg-fuchsia-500/15 dark:hover:bg-fuchsia-500/20 dark:border-[#E879F9]/45 dark:text-white dark:shadow-[0_0_18px_rgba(232,121,249,0.28)]'
                  : 'bg-[#F4F4F8] hover:bg-zinc-200/80 border border-zinc-200/90 text-[#09090B] dark:bg-white/[0.06] dark:hover:bg-white/[0.11] dark:border-white/[0.08] dark:text-zinc-200'
              }`}
              title="الإشعارات والتنبيهات"
              aria-label="الإشعارات"
            >
              <span
                key={bellSwingKey}
                onAnimationEnd={() => setIsBellRinging(false)}
                className={`inline-flex items-center justify-center ${
                  isBellRinging ? 'animate-bisho-bell-swing' : ''
                }`}
              >
                <Bell
                  className={`w-[20px] h-[20px] stroke-[1.9] transition-colors duration-200 ${
                    unreadCount > 0
                      ? 'text-[#C026D3] dark:text-[#E879F9] drop-shadow-[0_0_8px_rgba(192,38,211,0.3)] dark:drop-shadow-[0_0_10px_rgba(232,121,249,0.55)]'
                      : 'text-current'
                  }`}
                />
              </span>

              {currentUser && unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex items-center justify-center pointer-events-none">
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-[#C026D3] animate-ping opacity-35"
                  />
                  <span className="relative min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[10px] font-bold tabular-nums leading-none flex items-center justify-center ring-2 ring-white dark:ring-[#000000] shadow-[0_0_10px_rgba(232,121,249,0.65)]">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                </span>
              )}
            </button>
          </div>

          {/* ================= CENTER: вιѕнσ BRAND LOGO ================= */}
          <div className="flex-1 flex items-center justify-center max-w-sm px-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab('feed');
                const feedEl = document.getElementById('eva-feed-scroll-container');
                if (feedEl) {
                  feedEl.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              className="absolute left-1/2 -translate-x-1/2 cursor-pointer select-none active:scale-95 transition-transform flex items-center justify-center py-1"
              title="الصفحة الرئيسية - вιѕнσ"
              aria-label="вιѕнσ"
            >
              <span
                dir="ltr"
                className="inline-flex items-baseline font-semibold text-[23px] tracking-[0.14em] leading-none select-none"
              >
                <span className="text-[#09090B] dark:text-white transition-colors duration-200">вιѕн</span>
                <span className="bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] bg-clip-text text-transparent drop-shadow-[0_0_10px_rgba(232,121,249,0.55)]">
                  σ
                </span>
              </span>
            </button>
          </div>

          {/* ================= TOP LEFT CORNER (RTL END): USER PROFILE & ADMIN ================= */}
          <div className="flex items-center gap-2.5">
            {/* Admin shortcut if admin / moderator */}
            {currentUser && (currentUser.role === 'admin' || currentUser.role === 'moderator') && (
              <button
                type="button"
                onClick={() => setIsAdminConsoleOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#F4F4F8] hover:bg-zinc-200/70 dark:bg-white/10 dark:hover:bg-white/15 text-[#09090B] dark:text-white border border-zinc-200/80 dark:border-white/10 transition-all shadow-xs cursor-pointer"
                title="لوحة تحكم المشرف والإشراف"
              >
                <Shield className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                <span className="hidden sm:inline">إشراف вιѕнσ</span>
              </button>
            )}

            {/* Profile Avatar (Logged-In) OR Sleek Compact Login Button (Guest) */}
            {currentUser ? (
              <div
                onClick={() => {
                  setViewedProfileId(null);
                  setActiveTab('profile');
                }}
                className="w-10 h-10 rounded-full bg-[#F4F4F8] dark:bg-zinc-800 flex-shrink-0 flex items-center justify-center overflow-hidden border border-zinc-200 dark:border-zinc-700/50 cursor-pointer active:scale-95 transition-transform"
                title="الصفحة الشخصية"
              >
                <img
                  src={getAvatarOrDefault(currentUser?.avatar || (currentUser as any)?.avatar_url)}
                  alt="Profile"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    if (e.currentTarget.src !== DEFAULT_USER_AVATAR_SVG) {
                      e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                    }
                  }}
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthPromptMessage(null);
                  setIsAuthModalOpen(true);
                }}
                className="h-9 px-3.5 rounded-full bg-purple-500/12 hover:bg-purple-500/20 dark:bg-purple-500/18 dark:hover:bg-purple-500/28 border border-purple-500/30 dark:border-purple-400/35 text-purple-700 dark:text-purple-200 text-[12.5px] font-bold flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer shrink-0"
                title="تسجيل الدخول أو إنشاء حساب"
                aria-label="تسجيل الدخول"
              >
                <User className="w-3.5 h-3.5 stroke-[2.2]" />
                <span>دخول</span>
              </button>
            )}
          </div>

        </div>
      </header>

      {/* Realtime Instagram-grade Notifications Modal (only mount when open to avoid idle background work) */}
      {isNotificationsModalOpen && (
        <NotificationsModal
          isOpen={isNotificationsModalOpen}
          onClose={handleCloseNotifications}
          currentUser={currentUser}
        />
      )}
    </>
  );
};

export const Header = React.memo(HeaderComponent);
export default Header;
