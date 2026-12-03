import React, { useEffect, useMemo } from 'react';
import { Minimize2, Power } from 'lucide-react';
import { useEva } from '../context/EvaContext';
import { useWatchParty } from '../context/WatchPartyContext';
import { getUserDisplayName } from '../lib/usernameUtils';
import { AnimatedSheet } from './MotionPrimitives';
import {
  WatchSessionState,
  WatchTogetherLaunchSheet,
  WatchTogetherPlayer,
} from './WatchTogetherCinema';

/**
 * Top-level persistent Watch Party host overlay.
 * Keeps the single <WatchTogetherPlayer> instance mounted across ALL navigation
 * so switching between expanded in-chat cinema and floating PiP NEVER reloads
 * the YouTube iframe or resets video playback to 0:00.
 */
export const GlobalWatchPartyOverlay: React.FC = () => {
  const { currentUser, registerBackHandler } = useEva();
  const {
    activeWatchParty,
    activeWatchers,
    remoteSyncCommand,
    remindCooldownSec,
    dockRect,
    isLaunchSheetOpen,
    isHostEndConfirmOpen,
    openLaunchSheetForChat,
    closeLaunchSheet,
    startWatchParty,
    minimizeToPip,
    expandToRoom,
    requestCloseWatchParty,
    confirmEndRoomForEveryone,
    keepRoomInPip,
    broadcastSync,
    updatePlaybackSnapshot,
    setMutedState,
    remindWatchParty,
  } = useWatchParty();

  // Hardware/Android back button intercepts for Host End Confirmation & Launch Sheet
  useEffect(() => {
    if (!isHostEndConfirmOpen) return;
    return registerBackHandler(() => {
      keepRoomInPip();
      return true;
    });
  }, [isHostEndConfirmOpen, keepRoomInPip, registerBackHandler]);

  useEffect(() => {
    if (!isLaunchSheetOpen) return;
    return registerBackHandler(() => {
      closeLaunchSheet();
      return true;
    });
  }, [isLaunchSheetOpen, closeLaunchSheet, registerBackHandler]);

  const myId = String(currentUser?.id || '').trim();
  const myName =
    (currentUser ? getUserDisplayName(currentUser) : '') ||
    currentUser?.username ||
    'أنت';
  const myAvatar = String(
    currentUser?.avatar || (currentUser as any)?.avatar_url || ''
  );

  const playerSession = useMemo<WatchSessionState | null>(() => {
    if (!activeWatchParty) return null;
    return {
      url: activeWatchParty.videoUrl,
      mediaType: activeWatchParty.mediaType,
      videoId: activeWatchParty.videoId,
      title: activeWatchParty.videoTitle,
      thumbnail: activeWatchParty.thumbnail,
      channelName: activeWatchParty.channelName,
      startedById: activeWatchParty.startedById,
      startedByName: activeWatchParty.startedByName,
      initialTime: activeWatchParty.initialTime,
      initialPlaying: activeWatchParty.initialPlaying,
      sessionKey: activeWatchParty.sessionKey,
    };
  }, [
    activeWatchParty?.videoUrl,
    activeWatchParty?.mediaType,
    activeWatchParty?.videoId,
    activeWatchParty?.videoTitle,
    activeWatchParty?.thumbnail,
    activeWatchParty?.channelName,
    activeWatchParty?.startedById,
    activeWatchParty?.startedByName,
    activeWatchParty?.initialTime,
    activeWatchParty?.initialPlaying,
    activeWatchParty?.sessionKey,
  ]);

  const partnerName = activeWatchParty
    ? activeWatchParty.partnerInfo.group_name ||
      activeWatchParty.partnerInfo.username ||
      'صديقك'
    : 'صديقك';
  const partnerAvatar = activeWatchParty
    ? activeWatchParty.partnerInfo.avatar ||
      activeWatchParty.partnerInfo.avatar_url ||
      ''
    : '';

  return (
    <>
      {activeWatchParty && playerSession && (
        <WatchTogetherPlayer
          session={playerSession}
          isMinimized={activeWatchParty.viewMode === 'pip'}
          viewMode={activeWatchParty.viewMode}
          dockRect={dockRect}
          remoteSyncCommand={remoteSyncCommand}
          activeWatchers={activeWatchers}
          currentUserId={myId}
          currentUserName={myName}
          currentUserAvatar={myAvatar}
          isGroup={activeWatchParty.isGroup}
          isHost={activeWatchParty.isHost}
          participantsCount={activeWatchParty.participantsCount}
          maxViewers={activeWatchParty.maxViewers}
          externalMuted={activeWatchParty.isMuted}
          onMuteChange={(muted) => setMutedState(muted, 'user')}
          onExpandFromPip={expandToRoom}
          partnerName={partnerName}
          partnerAvatar={partnerAvatar}
          remindCooldownSec={remindCooldownSec}
          onRemind={remindWatchParty}
          onToggleMinimize={minimizeToPip}
          onChangeVideo={() =>
            openLaunchSheetForChat({
              roomId: activeWatchParty.roomId,
              chatId: activeWatchParty.chatId,
              isGroup: activeWatchParty.isGroup,
              partnerInfo: activeWatchParty.partnerInfo,
              participantIds: activeWatchParty.participantIds,
            })
          }
          onClose={requestCloseWatchParty}
          onLocalSync={broadcastSync}
          onSnapshotUpdate={updatePlaybackSnapshot}
        />
      )}

      <WatchTogetherLaunchSheet
        isOpen={isLaunchSheetOpen}
        onClose={closeLaunchSheet}
        onStart={(parsed) => startWatchParty(parsed)}
        initialUrl={activeWatchParty?.videoUrl || ''}
      />

      {/* Sleek Dark Frosted-Glass Host End Room Confirmation Sheet (Zero Native Alerts) */}
      <AnimatedSheet
        isOpen={isHostEndConfirmOpen}
        onClose={keepRoomInPip}
        zIndexClass="z-[150]"
        ariaLabel="إنهاء غرفة المشاهدة"
        backdropClassName="bg-black/65 backdrop-blur-sm"
        panelClassName="w-full max-w-md mx-auto rounded-t-3xl bg-[#111116]/95 backdrop-blur-xl border-t border-x border-white/10 px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-18px_50px_rgba(0,0,0,0.85)]"
      >
        <div className="w-10 h-1 rounded-full bg-white/15 mx-auto mb-5" />

        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/25 flex items-center justify-center mb-3.5 shadow-[0_0_24px_rgba(239,68,68,0.18)]">
            <Power className="w-5 h-5 text-red-400" />
          </div>
          <h3 className="text-[17px] font-extrabold text-white tracking-tight">
            إنهاء غرفة المشاهدة؟
          </h3>
          <p className="text-[13px] text-zinc-400 mt-1.5 leading-relaxed max-w-[290px]">
            سيتم إغلاق الغرفة وإيقاف البث المتزامن لدى جميع المشاركين في المحادثة.
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={confirmEndRoomForEveryone}
            className="w-full h-12 rounded-2xl bg-[#FF3B30]/90 hover:bg-[#FF3B30] text-white text-[14.5px] font-bold flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(255,59,48,0.28)] active:scale-[0.98] transition-all cursor-pointer"
          >
            <Power className="w-4 h-4" />
            <span>إنهاء الغرفة للجميع</span>
          </button>

          <button
            type="button"
            onClick={keepRoomInPip}
            className="w-full h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-100 text-[14.5px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Minimize2 className="w-4 h-4 text-purple-300" />
            <span>إبقاء الغرفة مصغّرة</span>
          </button>
        </div>
      </AnimatedSheet>
    </>
  );
};
