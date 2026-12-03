import React, { useState, useEffect, useCallback, useRef } from 'react';
import { BrowserRouter, useNavigate, useLocation, Routes, Route } from 'react-router-dom';
import { EvaProvider, useEva } from './context/EvaContext';
import { PresenceProvider } from './context/PresenceContext';
import { RealtimeSyncProvider } from './context/AppSyncContext';
import { EvaProfileProvider } from './context/EvaProfileContext';
import { CallProvider } from './context/CallContext';
import { WatchPartyProvider } from './context/WatchPartyContext';
import { UploadProvider } from './UploadContext';
import { isAccountSuspended } from './lib/security';
import { AnimatedScreen } from './components/MotionPrimitives';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { FeedScreen } from './components/FeedScreen';
import { ReelsScreen } from './components/ReelsScreen';
import { ExploreScreen } from './components/ExploreScreen';
import { DiscussionsScreen } from './components/DiscussionsScreen';
import { MessagesScreen, DirectChatView } from './components/ChatScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { NotificationsScreen } from './components/NotificationsScreen';
import { BannedScreen } from './components/BannedScreen';
import { CreatePostModal } from './components/CreatePostModal';
import { CreateHubModal } from './components/CreateHubModal';
import { UploadReelModal } from './components/UploadReelModal';
import { StoryViewerModal } from './components/StoryViewerModal';
import { StoryCreatorModal } from './components/StoryCreatorModal';
import { CommentsModal } from './components/CommentsModal';
import { ReportModal } from './components/ReportModal';
import { ShareModal } from './components/ShareModal';
import { AuthModal } from './components/AuthModal';
import { PostDetailView } from './components/PostDetailView';
import { FollowsListScreen } from './components/FollowsListScreen';
import { SupabaseSettingsModal } from './components/SupabaseSettingsModal';
import { AdminConsole } from './components/AdminConsole';
import { ToastContainer } from './components/ToastContainer';
import { LiveNotificationBanner } from './components/LiveNotificationBanner';
import { GlobalWatchPartyOverlay } from './components/GlobalWatchPartyOverlay';
import { SplashScreen, BishoPlanetOrb } from './components/SplashScreen';
import { WelcomeIntroScreen } from './components/WelcomeIntroScreen';
import { CompleteProfile } from './components/CompleteProfile';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ImageModerationWarningModal } from './components/ImageModerationWarningModal';
import { DevLabPage } from './components/DevLabPage';
import { DevLiveErrorToast } from './components/DevLiveErrorToast';
import { checkIsDevAccount } from './lib/devQaSandbox';
import { preloadEngine } from './services/preloadService';
import { safeDecode } from './lib/urlUtils';
import { getSupabaseClient, supabase as defaultSupabaseClient } from './lib/supabase';
import {
  fetchMaintenanceState,
  isStaffExemptFromMaintenance,
  type MaintenanceState,
} from './lib/maintenanceMode';
import {
  WELCOME_INTRO_TRIGGER_EVENT,
  WELCOME_INTRO_PREVIEW_EVENT,
  shouldShowWelcomeIntroForUser,
  clearPendingWelcomeIntro,
  isWelcomeIntroQueryParamActive,
  stripWelcomeIntroQueryParam,
} from './lib/welcomeIntro';
import { ThemeSelectionBottomSheet } from './components/ThemeSelectionBottomSheet';
import {
  THEME_PROMPT_TRIGGER_EVENT,
  shouldShowThemePromptForUser,
  markThemePromptCompleted,
} from './lib/themePrompt';

export { ProtectedRoute, CompleteProfile };

const MainAppContent: React.FC = () => {
  const {
    activeTab,
    previousTab,
    activeChatId,
    activeChatUser,
    viewedProfileId,
    currentUser,
    session: evaSession,
    isLoading,
    authInitializing,
    isAuthLoading,
    isProfileLoaded,
    isAuthModalOpen,
    setIsAuthModalOpen,
    requireAuth,
    isCompletingSignUp,
    isFollowsListOpen,
    setActiveTab,
    setViewedProfileId,
    setViewedProfileUser,
    setActiveChatId,
    setActiveChatUser,
    openUserProfile,
    pushNavigation,
    goBack,
    navDirection,
    isDevLabOpen,
    devLabInitialTab,
    closeDevLab,
    resetToHomeView,
    supabaseConfig,
    theme,
    setTheme,
    showToast,
  } = useEva();
  const { isInitialized: isAuthInitialized, session: authSession } = useAuth();
  const isDevAccount = checkIsDevAccount(currentUser, authSession || evaSession);
  const [maintenanceState, setMaintenanceState] = useState<MaintenanceState>({
    enabled: false,
    message: '',
  });

  // Respect admin_controls maintenance mode for both Guests and authenticated non-staff users
  useEffect(() => {
    let active = true;
    const client = getSupabaseClient(supabaseConfig) || defaultSupabaseClient;
    if (!client) return;

    const loadMaintenance = async () => {
      const next = await fetchMaintenanceState(client);
      if (active) {
        setMaintenanceState(next);
      }
    };

    void loadMaintenance();

    let channel: any = null;
    try {
      channel = client
        .channel('bisho_admin_controls_maintenance')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'admin_controls' },
          () => {
            void loadMaintenance();
          }
        )
        .subscribe();
    } catch {}

    return () => {
      active = false;
      if (channel) {
        try {
          void client.removeChannel(channel);
        } catch {}
      }
    };
  }, [supabaseConfig]);
  const [isDevUrl, setIsDevUrl] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return new URLSearchParams(window.location.search).get('devlab') === '1';
    } catch {
      return false;
    }
  });

  const handleExitDevLab = useCallback(() => {
    setIsDevUrl(false);
    closeDevLab();
    if (typeof window !== 'undefined') {
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {}
    }
  }, [closeDevLab]);

  const navigate = useNavigate();
  const location = useLocation();
  const mainRef = useRef<HTMLElement | null>(null);
  const profileOverlayRef = useRef<HTMLDivElement | null>(null);

  // Track visited tabs so they remain kept-alive in the DOM after first visit (including Reels paused in background)
  const [visitedTabs, setVisitedTabs] = useState<Record<string, boolean>>({
    feed: true,
    chat: false,
    reels: false,
    explore: false,
    notifications: false,
    discussions: false,
  });

  // Per-tab vertical scrollTop memory (0ms exact scroll restoration across tab switches)
  const tabScrollTopRef = useRef<Record<string, number>>({});
  const profileScrollTopRef = useRef<Record<string, number>>({});
  const lastActiveTabRef = useRef<string>(activeTab);

  useEffect(() => {
    const prevTab = lastActiveTabRef.current;
    if (prevTab !== activeTab) {
      if (mainRef.current) {
        tabScrollTopRef.current[prevTab] = mainRef.current.scrollTop;
      }
      lastActiveTabRef.current = activeTab;
      requestAnimationFrame(() => {
        if (mainRef.current && activeTab !== 'reels') {
          const savedY = tabScrollTopRef.current[activeTab] ?? 0;
          mainRef.current.scrollTop = savedY;
        }
      });
    }
    setVisitedTabs((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
  }, [activeTab]);

  const [isSplashMinTimeDone, setIsSplashMinTimeDone] = useState(false);
  const [isAppReady, setIsAppReady] = useState(false);
  const [showSplash, setShowSplash] = useState(() => !isWelcomeIntroQueryParamActive());
  const [welcomeIntroSession, setWelcomeIntroSession] = useState<{
    key: number;
    userId: string | null;
    previewMode: boolean;
  } | null>(() =>
    isWelcomeIntroQueryParamActive()
      ? { key: Date.now(), userId: null, previewMode: true }
      : null
  );

  // Support `?intro=1` anytime (including SPA route transitions)
  useEffect(() => {
    if (isWelcomeIntroQueryParamActive()) {
      setShowSplash(false);
      setIsAppReady(true);
      setWelcomeIntroSession((prev) =>
        prev?.previewMode ? prev : { key: Date.now(), userId: currentUser?.id || null, previewMode: true }
      );
    }
  }, [location.search, currentUser?.id]);

  // Listen for Founder/Admin instant preview trigger from SettingsScreen
  useEffect(() => {
    const handlePreviewTrigger = () => {
      setShowSplash(false);
      setIsAppReady(true);
      setWelcomeIntroSession({
        key: Date.now(),
        userId: currentUser?.id || null,
        previewMode: true,
      });
    };
    window.addEventListener(WELCOME_INTRO_PREVIEW_EVENT, handlePreviewTrigger);
    return () => {
      window.removeEventListener(WELCOME_INTRO_PREVIEW_EVENT, handlePreviewTrigger);
    };
  }, [currentUser?.id]);

  const checkAndActivateWelcomeIntro = useCallback(() => {
    const uid = currentUser?.id;
    if (!uid || isCompletingSignUp || isAuthModalOpen || isDevUrl || isDevLabOpen) return;
    if (isAccountSuspended(currentUser)) return;
    if (authInitializing || !isAuthInitialized) return;

    const activeSessionUser = (authSession || evaSession)?.user || null;

    if (
      shouldShowWelcomeIntroForUser({
        userId: uid,
        authUser: activeSessionUser,
        profileCreatedAt: (currentUser as any)?.created_at || null,
      })
    ) {
      setWelcomeIntroSession((prev) =>
        prev ? prev : { key: Date.now(), userId: uid, previewMode: false }
      );
      setShowSplash(false);
      setIsAppReady(true);
    }
  }, [
    currentUser,
    isCompletingSignUp,
    isAuthModalOpen,
    isDevUrl,
    isDevLabOpen,
    authInitializing,
    isAuthInitialized,
    authSession,
    evaSession,
  ]);

  useEffect(() => {
    if (!currentUser?.id) {
      setWelcomeIntroSession((prev) => (prev?.previewMode ? prev : null));
      return;
    }
    checkAndActivateWelcomeIntro();
  }, [currentUser?.id, checkAndActivateWelcomeIntro]);

  useEffect(() => {
    const handleIntroTrigger = () => {
      checkAndActivateWelcomeIntro();
    };
    window.addEventListener(WELCOME_INTRO_TRIGGER_EVENT, handleIntroTrigger);
    return () => {
      window.removeEventListener(WELCOME_INTRO_TRIGGER_EVENT, handleIntroTrigger);
    };
  }, [checkAndActivateWelcomeIntro]);

  const handleFinishWelcomeIntro = useCallback(() => {
    setWelcomeIntroSession((prev) => {
      if (prev?.userId && !prev.previewMode) {
        clearPendingWelcomeIntro(prev.userId);
      }
      return null;
    });
    stripWelcomeIntroQueryParam();
  }, []);

  const [themePromptUserId, setThemePromptUserId] = useState<string | null>(null);
  const [themePromptTriggerTick, setThemePromptTriggerTick] = useState(0);

  useEffect(() => {
    const onTrigger = () => {
      setThemePromptTriggerTick((tick) => tick + 1);
    };
    window.addEventListener(THEME_PROMPT_TRIGGER_EVENT, onTrigger);
    return () => {
      window.removeEventListener(THEME_PROMPT_TRIGGER_EVENT, onTrigger);
    };
  }, []);

  const isInsideChatRoom = Boolean(activeChatId || activeChatUser);
  const isProfileOverlayOpen = Boolean(activeTab === 'profile' || viewedProfileId);

  useEffect(() => {
    const uid = currentUser?.id ? String(currentUser.id) : null;
    if (!uid) {
      setThemePromptUserId(null);
      return;
    }

    if (themePromptUserId && themePromptUserId !== uid) {
      setThemePromptUserId(null);
    }

    const canCheckHomeFeed =
      activeTab === 'feed' &&
      !showSplash &&
      !welcomeIntroSession &&
      !isCompletingSignUp &&
      !isAuthModalOpen &&
      !isProfileOverlayOpen &&
      !isInsideChatRoom &&
      !isFollowsListOpen &&
      !isDevUrl &&
      !isDevLabOpen &&
      !maintenanceState.enabled &&
      !isAccountSuspended(currentUser) &&
      !authInitializing &&
      isAuthInitialized;

    if (!canCheckHomeFeed) return;

    const activeSessionUser = (authSession || evaSession)?.user || null;
    if (
      !shouldShowThemePromptForUser({
        userId: uid,
        authUser: activeSessionUser,
      })
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (
        shouldShowThemePromptForUser({
          userId: uid,
          authUser: activeSessionUser,
        })
      ) {
        setThemePromptUserId(uid);
      }
    }, 380);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    currentUser,
    themePromptUserId,
    themePromptTriggerTick,
    activeTab,
    showSplash,
    welcomeIntroSession,
    isCompletingSignUp,
    isAuthModalOpen,
    isProfileOverlayOpen,
    isInsideChatRoom,
    isFollowsListOpen,
    isDevUrl,
    isDevLabOpen,
    maintenanceState.enabled,
    authInitializing,
    isAuthInitialized,
    authSession,
    evaSession,
  ]);

  const handleSelectInitialTheme = useCallback(
    (choice: 'dark' | 'light') => {
      setTheme(choice);
      if (currentUser?.id) {
        void markThemePromptCompleted(currentUser.id);
      }
      setThemePromptUserId(null);
      showToast(
        choice === 'dark' ? 'تم تفعيل الوضع الداكن' : 'تم تفعيل الوضع المشرق',
        undefined,
        'success'
      );
    },
    [currentUser?.id, setTheme, showToast]
  );

  const handleDismissInitialTheme = useCallback(() => {
    if (currentUser?.id) {
      void markThemePromptCompleted(currentUser.id);
    }
    setThemePromptUserId(null);
  }, [currentUser?.id]);

  const triggerSmoothSplashTransition = useCallback(() => {
    if (isWelcomeIntroQueryParamActive()) {
      setIsSplashMinTimeDone(true);
      setIsAppReady(true);
      setShowSplash(false);
      void preloadEngine.prewarmAppContent().catch(() => {});
      return () => {};
    }

    setIsSplashMinTimeDone(false);
    setIsAppReady(false);
    setShowSplash(true);

    let cancelled = false;

    const loadApp = async () => {
      await Promise.all([
        new Promise((resolve) => setTimeout(resolve, 1600)),
        Promise.race([
          preloadEngine.prewarmAppContent().catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 1800)),
        ]),
      ]);

      if (!cancelled) {
        setIsSplashMinTimeDone(true);
      }
    };

    void loadApp();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const cleanup = triggerSmoothSplashTransition();
    return cleanup;
  }, [triggerSmoothSplashTransition]);

  useEffect(() => {
    if (!showSplash || !isSplashMinTimeDone) return;
    if (authInitializing || !isAuthInitialized || isLoading || isAuthLoading) return;

    setIsAppReady(true);
    const unmountTimer = setTimeout(() => {
      setShowSplash(false);
    }, 420);

    return () => {
      clearTimeout(unmountTimer);
    };
  }, [showSplash, isSplashMinTimeDone, authInitializing, isAuthInitialized, isLoading, isAuthLoading]);

  // Global Error Listeners for Uncaught Errors & Unhandled Rejections
  useEffect(() => {
    const handleGlobalError = (event: ErrorEvent) => {
      console.error('[GLOBAL APP ERROR]', event.error || event.message);
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      console.error('[GLOBAL APP ERROR] Unhandled Promise Rejection:', event.reason);
    };

    window.addEventListener('error', handleGlobalError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('error', handleGlobalError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  // Hydrate initial deep-link URL once on cold load without fighting navStack / popstate
  const hasHydratedInitialUrlRef = useRef(false);
  useEffect(() => {
    if (hasHydratedInitialUrlRef.current) {
      if (location.pathname === '/login' && !currentUser) {
        setIsAuthModalOpen(true);
      }
      return;
    }
    hasHydratedInitialUrlRef.current = true;
    try {
      const path = location.pathname;

      if (path.startsWith('/profile/')) {
        const rawPid = path.replace('/profile/', '').trim();
        const pid = safeDecode(rawPid);
        if (pid && pid !== 'undefined' && pid !== 'null') {
          openUserProfile(pid);
        } else {
          setViewedProfileId(null);
          setViewedProfileUser(null);
          setActiveTab('profile');
        }
      } else if (path === '/profile') {
        setViewedProfileId(null);
        setViewedProfileUser(null);
        setActiveTab('profile');
      } else if (path.startsWith('/chat/')) {
        const rawCid = path.replace('/chat/', '').trim();
        const cid = safeDecode(rawCid);
        if (cid && cid !== 'undefined' && cid !== 'null') {
          pushNavigation({
            tab: 'chat',
            activeChatUserId: cid,
            activeChatUser: null,
            viewingProfileId: null,
            viewingProfileUser: null,
          });
        } else {
          setActiveTab('chat');
        }
      } else if (path === '/chat') {
        setActiveTab('chat');
      } else if (path === '/reels') {
        setActiveTab('reels');
      } else if (path === '/explore') {
        setActiveTab('explore');
      } else if (path === '/notifications') {
        setActiveTab('notifications');
      } else if (path === '/discussions') {
        setActiveTab('discussions');
      } else if (path === '/login') {
        setIsAuthModalOpen(true);
      }
    } catch (err) {
      console.warn('Initial URL hydration error caught safely:', err);
    }
  }, [location.pathname]);

  // Preserve & restore per-profile scrollTop cleanly when switching between own Profile and visited profiles
  const lastProfileKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const isProfileOpen = Boolean(activeTab === 'profile' || viewedProfileId);
    const nextKey = viewedProfileId ? `user_${viewedProfileId}` : 'me';

    if (profileOverlayRef.current && lastProfileKeyRef.current && lastProfileKeyRef.current !== nextKey) {
      profileScrollTopRef.current[lastProfileKeyRef.current] = profileOverlayRef.current.scrollTop;
    }

    if (isProfileOpen) {
      lastProfileKeyRef.current = nextKey;
      requestAnimationFrame(() => {
        if (profileOverlayRef.current) {
          profileOverlayRef.current.scrollTop = profileScrollTopRef.current[nextKey] ?? 0;
        }
      });
    }
  }, [activeTab, viewedProfileId]);

  // Direct Entry Rule: when a valid session signs in from Guest Mode, keep their current screen/scroll position
  // and only clean up dedicated auth routes (/login, /complete-profile, /auth/callback)
  const prevSignedInUserIdRef = useRef<string | null>(
    currentUser?.id ? String(currentUser.id) : null
  );
  useEffect(() => {
    if (authInitializing || isAuthLoading) return;
    if (!currentUser) {
      prevSignedInUserIdRef.current = null;
      return;
    }
    if (isCompletingSignUp) return;

    const currentId = String(currentUser.id);
    prevSignedInUserIdRef.current = currentId;

    const hasDevQuery =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('devlab') === '1';

    if (
      location.pathname === '/login' ||
      location.pathname === '/complete-profile' ||
      location.pathname === '/auth/callback'
    ) {
      navigate(hasDevQuery ? '/?devlab=1' : '/', { replace: true });
    }
  }, [
    authInitializing,
    isAuthLoading,
    currentUser?.id,
    isCompletingSignUp,
    location.pathname,
    navigate,
  ]);

  const handleCompleteOnboarding = useCallback(() => {
    resetToHomeView({ replaceUrl: false, scrollTop: true });
    const hasDevQuery =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('devlab') === '1';
    if (
      location.pathname === '/complete-profile' ||
      location.pathname === '/login' ||
      location.pathname === '/auth/callback' ||
      location.pathname !== '/'
    ) {
      navigate(hasDevQuery ? '/?devlab=1' : '/', { replace: true });
    }
    requestAnimationFrame(() => {
      try {
        mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        if (mainRef.current) mainRef.current.scrollTop = 0;
      }
    });
  }, [location.pathname, navigate, resetToHomeView]);

  const handleNavigateProfile = useCallback(
    (userOrId?: any) => {
      if (userOrId) {
        openUserProfile(userOrId);
      } else {
        if (!requireAuth('سجّل دخولك للوصول إلى ملفك الشخصي')) return;
        setActiveTab('profile');
      }
    },
    [openUserProfile, requireAuth, setActiveTab]
  );

  const handleCloseChatRoom = useCallback(() => {
    goBack();
  }, [goBack]);

  const isChatListMode = activeTab === 'chat' && !isInsideChatRoom;
  const isReelsMode = activeTab === 'reels';
  const isExploreMode = activeTab === 'explore';
  const isNotificationsMode = activeTab === 'notifications';
  const hideHeader =
    isInsideChatRoom ||
    isReelsMode ||
    isProfileOverlayOpen ||
    isExploreMode ||
    isNotificationsMode;
  const hideBottomNav = isInsideChatRoom;

  // Keep Home Feed active in the base layer when on 'feed' OR when an overlay (Profile / ChatRoom) is opened over 'feed'
  const isHomeActive =
    activeTab === 'feed' ||
    ((isProfileOverlayOpen || isInsideChatRoom) && previousTab === 'feed') ||
    !['feed', 'reels', 'explore', 'discussions', 'chat', 'profile', 'notifications'].includes(activeTab);

  // Never allow stale /complete-profile URLs to block or interrupt the user
  useEffect(() => {
    if (location.pathname !== '/complete-profile') return;
    const isDevUrlNow =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('devlab') === '1';
    navigate(isDevUrlNow ? '/?devlab=1' : '/', { replace: true });
  }, [location.pathname, navigate]);

  const renderMainContent = () => {
    // Only block with boot loader when no cached profile exists yet (0ms instant Home on revisit!)
    if (!currentUser && (authInitializing || !isAuthInitialized || isLoading || isAuthLoading)) {
      return (
        <div
          dir="rtl"
          className="fixed inset-0 z-[200] flex flex-col items-center justify-center gap-3 bg-[#000000] text-white transition-opacity duration-300"
        >
          <div className="w-9 h-9 rounded-full border-2 border-white/15 border-t-[#C026D3] animate-spin" />
          {isDevUrl && (
            <span className="text-xs font-semibold text-zinc-400">جاري التحقق من الحساب...</span>
          )}
        </div>
      );
    }

    // Respect admin_controls maintenance mode for both Guests and non-staff users
    if (
      maintenanceState.enabled &&
      !isDevAccount &&
      !isStaffExemptFromMaintenance(currentUser)
    ) {
      return (
        <div
          dir="rtl"
          className="fixed inset-0 z-[200] flex flex-col items-center justify-center px-6 text-center bg-[#000000] text-white select-none overflow-hidden"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 flex items-center justify-center"
          >
            <div
              className="w-[460px] h-[460px] rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(168,85,247,0.18) 0%, rgba(192,38,211,0.06) 45%, transparent 72%)',
              }}
            />
          </div>
          <div className="relative z-10 flex flex-col items-center max-w-sm space-y-5">
            <BishoPlanetOrb />
            <div className="space-y-2">
              <span className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold bg-purple-500/15 border border-purple-400/30 text-purple-200">
                وضع الصيانة
              </span>
              <h1 className="text-xl font-extrabold text-white tracking-tight">
                نعود إليكم قريباً
              </h1>
              <p className="text-[13.5px] leading-relaxed text-zinc-400">
                {maintenanceState.message}
              </p>
            </div>
            {!currentUser && (
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="mt-2 px-4 py-2 rounded-full text-[12px] font-semibold text-zinc-400 hover:text-white border border-white/10 hover:border-purple-400/40 bg-white/[0.03] transition-colors cursor-pointer"
              >
                دخول الإدارة
              </button>
            )}
          </div>
          <AuthModal forced={isCompletingSignUp} onComplete={handleCompleteOnboarding} />
          <ToastContainer />
        </div>
      );
    }

    // DIRECT ?devlab=1 NON-DEV ACCOUNT BLOCK (Logged in as non-dev user or Guest)
    if (isDevUrl && !isDevAccount) {
      return (
        <div
          dir="rtl"
          data-theme={theme}
          className="fixed inset-0 z-[200] overflow-y-auto bg-[#F6F6F9] dark:bg-[#000000] text-[#09090B] dark:text-white flex items-center justify-center p-6"
        >
          <div className="w-full max-w-sm rounded-[24px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.08] p-6 text-center space-y-4 shadow-xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/12 border border-rose-500/25 text-rose-500 flex items-center justify-center text-xl font-extrabold">
              !
            </div>
            <div className="space-y-1.5">
              <h2 className="text-[17px] font-extrabold text-[#09090B] dark:text-white">
                غير مصرح بالوصول
              </h2>
              <p className="text-[13px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                هذه الصفحة مخصصة لحساب المطور فقط ولا يمكن فتحها من هذا الحساب.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExitDevLab}
              className="w-full h-11 rounded-full bg-[#09090B] dark:bg-white text-white dark:text-[#09090B] text-[13.5px] font-bold active:scale-[0.98] transition-transform cursor-pointer"
            >
              العودة إلى التطبيق
            </button>
          </div>
          <ToastContainer />
        </div>
      );
    }

    // STANDALONE FULL-SCREEN DEVELOPER QA LAB PAGE (Zero Header, Zero BottomNav, STRICTLY gated)
    if ((isDevUrl || isDevLabOpen) && isDevAccount) {
      return (
        <div
          data-theme={theme}
          className="fixed inset-0 z-[200] overflow-y-auto bg-[#F6F6F9] dark:bg-[#000000] text-[#09090B] dark:text-white antialiased font-sans"
        >
          <DevLabPage initialTab={devLabInitialTab} onClose={handleExitDevLab} />
          <ToastContainer />
        </div>
      );
    }

    if (currentUser?.id && isAccountSuspended(currentUser)) {
      return (
        <>
          <BannedScreen />
          <AuthModal forced={isCompletingSignUp} onComplete={handleCompleteOnboarding} />
          <ToastContainer />
        </>
      );
    }

    return (
      <div
        data-theme={theme}
        className="h-screen w-screen max-w-full bg-white dark:bg-[#000000] text-[#09090B] dark:text-slate-100 antialiased flex flex-col font-sans selection:bg-purple-500/30 selection:text-purple-700 dark:selection:text-purple-200 overflow-hidden overscroll-none relative transition-all duration-300 animate-in fade-in"
        style={{ height: '100dvh' }}
      >
        <div className={hideHeader ? 'hidden' : 'contents'}>
          <Header />
        </div>

        <main
          ref={mainRef}
          className={`flex-1 w-full h-[100dvh] max-w-full box-border relative ${
            isInsideChatRoom || isReelsMode
              ? 'h-full overflow-hidden p-0 m-0'
              : activeTab === 'feed' || isExploreMode || isNotificationsMode || activeTab === 'chat' || activeTab === 'profile'
              ? 'overflow-y-auto scroll-container max-w-xl mx-auto p-0 m-0'
              : 'overflow-y-auto scroll-container max-w-xl mx-auto px-3 sm:px-4 pt-16'
          }`}
          style={isReelsMode ? { height: '100%', overflow: 'hidden' } : undefined}
        >
          <div
            className="h-full w-full"
            style={isReelsMode ? { height: '100%', width: '100%', overflow: 'hidden' } : undefined}
          >
            {/* 1. KEEP-ALIVE HOME FEED (Never unmounted from the DOM; preserves images, videos, state & exact scroll position) */}
            <div
              className={
                isHomeActive
                  ? `block h-full w-full ${
                      activeTab === 'feed' && !isProfileOverlayOpen && !isInsideChatRoom
                        ? navDirection === 'pop'
                          ? 'bisho-pop-enter'
                          : 'bisho-tab-enter'
                        : ''
                    }`
                  : 'hidden'
              }
            >
              <FeedScreen />
            </div>

            {/* 2. KEEP-ALIVE EXPLORE VIEW */}
            {(visitedTabs.explore || activeTab === 'explore') && (
              <div
                className={
                  activeTab === 'explore'
                    ? `block h-full w-full ${navDirection === 'pop' ? 'bisho-pop-enter' : 'bisho-tab-enter'}`
                    : 'hidden'
                }
              >
                <ExploreScreen />
              </div>
            )}

            {/* 3. KEEP-ALIVE MESSAGES LIST VIEW */}
            {(visitedTabs.chat || activeTab === 'chat') && (
              <div
                className={
                  activeTab === 'chat' || ((isProfileOverlayOpen || isInsideChatRoom) && previousTab === 'chat')
                    ? `block h-full w-full ${
                        activeTab === 'chat' && !isProfileOverlayOpen && !isInsideChatRoom
                          ? navDirection === 'pop'
                            ? 'bisho-pop-enter'
                            : 'bisho-tab-enter'
                          : ''
                      }`
                    : 'hidden'
                }
              >
                <MessagesScreen />
              </div>
            )}

            {/* 4. KEEP-ALIVE NOTIFICATIONS VIEW */}
            {(visitedTabs.notifications || activeTab === 'notifications') && (
              <div
                className={
                  activeTab === 'notifications'
                    ? `block h-full w-full ${
                        navDirection === 'push'
                          ? 'bisho-push-enter'
                          : navDirection === 'pop'
                          ? 'bisho-pop-enter'
                          : 'bisho-tab-enter'
                      }`
                    : 'hidden'
                }
              >
                <NotificationsScreen />
              </div>
            )}

            {/* 5. KEEP-ALIVE DISCUSSIONS VIEW */}
            {(visitedTabs.discussions || activeTab === 'discussions') && (
              <div
                className={
                  activeTab === 'discussions'
                    ? `block h-full w-full ${navDirection === 'pop' ? 'bisho-pop-enter' : 'bisho-tab-enter'}`
                    : 'hidden'
                }
              >
                <DiscussionsScreen />
              </div>
            )}

            {/* 6. KEEP-ALIVE REELS VIEW (Stays mounted paused when switching tabs & resumes exact same Reel) */}
            {(visitedTabs.reels || activeTab === 'reels') && (
              <div
                className={
                  activeTab === 'reels'
                    ? `block h-full w-full ${navDirection === 'pop' ? 'bisho-pop-enter' : 'bisho-tab-enter'}`
                    : 'hidden'
                }
              >
                <ReelsScreen
                  currentUser={currentUser}
                  onNavigateProfile={handleNavigateProfile}
                  isTabActive={activeTab === 'reels' && !isProfileOverlayOpen && !isInsideChatRoom}
                />
              </div>
            )}
          </div>
        </main>

        {/* FULL-SCREEN OVERLAY LAYER 1: Visited or Own Profile View */}
        {isProfileOverlayOpen && (
          <div
            ref={profileOverlayRef}
            onScroll={(e) => {
              const key = viewedProfileId ? `user_${viewedProfileId}` : 'me';
              profileScrollTopRef.current[key] = e.currentTarget.scrollTop;
            }}
            className="fixed inset-0 z-40 bg-white dark:bg-[#000000] overflow-y-auto overscroll-y-contain gpu-layer transition-colors duration-200"
          >
            <AnimatedScreen
              transitionKey={`profile-${viewedProfileId || 'me'}`}
              direction={navDirection === 'pop' ? 'pop' : 'push'}
              className="max-w-xl mx-auto w-full min-h-full"
            >
              <ProfileScreen />
            </AnimatedScreen>
          </div>
        )}

        {/* FULL-SCREEN OVERLAY LAYER 2: Active Direct or Group Chat Conversation */}
        {isInsideChatRoom && (
          <div className="fixed inset-0 z-[45] bg-white dark:bg-[#000000] overflow-y-auto overscroll-y-contain gpu-layer transition-colors duration-200">
            <AnimatedScreen
              transitionKey={`chat-${activeChatId || activeChatUser?.id || 'active'}`}
              direction={navDirection === 'pop' ? 'pop' : 'push'}
              className="max-w-2xl mx-auto w-full h-full"
            >
              <DirectChatView onBack={handleCloseChatRoom} />
            </AnimatedScreen>
          </div>
        )}

        {!hideBottomNav && <BottomNav />}

        <CreateHubModal setActiveTab={setActiveTab} />
        <CreatePostModal />
        <UploadReelModal />
        <StoryViewerModal />
        <StoryCreatorModal />
        <CommentsModal />
        <ReportModal />
        <ShareModal />
        <AuthModal forced={isCompletingSignUp} onComplete={handleCompleteOnboarding} />
        <SupabaseSettingsModal />
        <AdminConsole />
        <PostDetailView />
        {isFollowsListOpen && <FollowsListScreen />}

        <ImageModerationWarningModal />
        <GlobalWatchPartyOverlay />
        <ThemeSelectionBottomSheet
          open={Boolean(themePromptUserId && currentUser?.id && themePromptUserId === currentUser.id)}
          currentTheme={theme}
          onSelectTheme={handleSelectInitialTheme}
          onDismiss={handleDismissInitialTheme}
        />
        <ToastContainer />
        <LiveNotificationBanner />
      </div>
    );
  };

  return (
    <div
      data-theme={theme}
      className="relative w-full h-screen overflow-hidden bg-white dark:bg-[#000000] antialiased transition-colors duration-200"
      style={{ height: '100dvh' }}
    >
      <div className="absolute inset-0 w-full h-full">
        {renderMainContent()}
      </div>

      {showSplash && !welcomeIntroSession && !isDevUrl && (
        <SplashScreen isExiting={isAppReady} />
      )}

      {welcomeIntroSession && !isDevUrl && (
        <WelcomeIntroScreen
          key={welcomeIntroSession.key}
          userId={welcomeIntroSession.userId}
          previewMode={welcomeIntroSession.previewMode}
          onFinish={handleFinishWelcomeIntro}
        />
      )}

      {isDevAccount && (
        <DevLiveErrorToast isHidden={isDevUrl || isDevLabOpen} />
      )}
    </div>
  );
};

const AppPresenceBridge: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useEva();
  return (
    <PresenceProvider
      currentUserId={currentUser?.id || null}
      showOnlineStatus={currentUser?.show_online_status !== false}
    >
      {children}
    </PresenceProvider>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <UploadProvider>
        <EvaProvider>
          <AppPresenceBridge>
            <RealtimeSyncProvider>
              <EvaProfileProvider>
                <AuthProvider>
                  <BrowserRouter>
                    <CallProvider>
                      <WatchPartyProvider>
                        <ErrorBoundary>
                          <MainAppContent />
                        </ErrorBoundary>
                      </WatchPartyProvider>
                    </CallProvider>
                  </BrowserRouter>
                </AuthProvider>
              </EvaProfileProvider>
            </RealtimeSyncProvider>
          </AppPresenceBridge>
        </EvaProvider>
      </UploadProvider>
    </ErrorBoundary>
  );
}
