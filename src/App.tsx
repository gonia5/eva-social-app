import React from 'react';
import { EvaProvider, useEva } from './context/EvaContext';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { FeedScreen } from './components/FeedScreen';
import { ReelsScreen } from './components/ReelsScreen';
import { ExploreScreen } from './components/ExploreScreen';
import { DiscussionsScreen } from './components/DiscussionsScreen';
import { ChatScreen } from './components/ChatScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { BannedScreen } from './components/BannedScreen';
import { CreatePostModal } from './components/CreatePostModal';
import { UploadReelModal } from './components/UploadReelModal';
import { StoryViewerModal } from './components/StoryViewerModal';
import { CommentsModal } from './components/CommentsModal';
import { ReportModal } from './components/ReportModal';
import { AuthModal } from './components/AuthModal';
import { SupabaseSettingsModal } from './components/SupabaseSettingsModal';
import { AdminConsole } from './components/AdminConsole';
import { ToastContainer } from './components/ToastContainer';
import { LiveNotificationBanner } from './components/LiveNotificationBanner';

const MainAppContent: React.FC = () => {
  const { activeTab, activeChatId, currentUser } = useEva();

  // Strict Fresh Session & Auth Guard: Mandatory Login/Register screen on new device or logged out state
  if (!currentUser) {
    return (
      <div className="h-[100dvh] h-screen w-full bg-[#07060D] text-slate-100 flex items-center justify-center font-sans overflow-hidden relative p-4">
        <AuthModal forced={true} />
        <ToastContainer />
      </div>
    );
  }

  // Hide default Header inside active chat room, full screen Reels mode, or Profile screen
  const isInsideChatRoom = activeTab === 'chat' && activeChatId !== null;
  const isReelsMode = activeTab === 'reels';
  const isProfileMode = activeTab === 'profile';
  const hideHeader = isInsideChatRoom || isReelsMode || isProfileMode;

  // If user is banned, block and show suspended screen
  if (currentUser.is_banned || currentUser.status === 'banned') {
    return (
      <>
        <BannedScreen />
        <AuthModal />
        <ToastContainer />
      </>
    );
  }

  return (
    <div className="h-[100dvh] h-screen w-full max-w-full bg-[#07060D] text-slate-100 flex flex-col font-sans selection:bg-purple-500/30 selection:text-purple-200 overflow-hidden relative">
      {/* 1. Top Header */}
      {!hideHeader && <Header />}

      {/* 2. Active View Container (Main Scrollable Viewport - Direct Instant Render) */}
      <main
        className={`flex-1 w-full max-w-full box-border relative overscroll-y-contain ${
          isReelsMode
            ? 'overflow-hidden p-0'
            : 'overflow-y-auto touch-pan-y max-w-xl mx-auto px-3 sm:px-4'
        }`}
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <div className={isReelsMode ? 'h-full w-full' : 'min-h-full pb-28 sm:pb-32'}>
          {activeTab === 'feed' && <FeedScreen />}
          {activeTab === 'reels' && <ReelsScreen />}
          {activeTab === 'explore' && <ExploreScreen />}
          {activeTab === 'discussions' && <DiscussionsScreen />}
          {activeTab === 'chat' && <ChatScreen />}
          {activeTab === 'profile' && <ProfileScreen />}
        </div>
      </main>

      {/* 3. Fixed / Floating Bottom Navigation */}
      <BottomNav />

      {/* Modals & Overlays */}
      <CreatePostModal />
      <UploadReelModal />
      <StoryViewerModal />
      <CommentsModal />
      <ReportModal />
      <AuthModal />
      <SupabaseSettingsModal />
      <AdminConsole />

      {/* Real-time Toast Alerts & Live Floating Notification Banner */}
      <ToastContainer />
      <LiveNotificationBanner />
    </div>
  );
};

export default function App() {
  return (
    <EvaProvider>
      <MainAppContent />
    </EvaProvider>
  );
}
