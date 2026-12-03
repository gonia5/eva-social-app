// Global coordinator for BISHO Home Feed video playback, shared mute sync,
// single-active-video enforcement, overlay pause control, and seamless Reels handoff.

type Listener = () => void;

export interface PendingReelHandoff {
  id: string;
  videoUrl: string;
  currentTime: number;
  isMuted: boolean;
  origin?: 'feed' | 'other';
  feedScrollTop?: number;
  postSnapshot?: any;
  createdAt: number;
}

class FeedVideoCoordinator {
  private _isMuted: boolean = true;
  private _watchPartyAudioActive: boolean = false;
  private _activePlayerId: string | null = null;
  private _blockingOverlays: Set<string> = new Set();
  private _muteListeners: Set<Listener> = new Set();
  private _activeListeners: Set<Listener> = new Set();
  private _blockListeners: Set<Listener> = new Set();
  private _pendingHandoff: PendingReelHandoff | null = null;
  private _handoffListeners: Set<(handoff: PendingReelHandoff) => void> = new Set();
  private _returnFeedScrollTop: number | null = null;

  get isMuted(): boolean {
    return this._watchPartyAudioActive ? true : this._isMuted;
  }

  get isWatchPartyAudioActive(): boolean {
    return this._watchPartyAudioActive;
  }

  setWatchPartyAudioActive(active: boolean): void {
    if (this._watchPartyAudioActive === active) return;
    this._watchPartyAudioActive = active;
    if (active) {
      this._isMuted = true;
      if (typeof document !== 'undefined') {
        document.querySelectorAll('video[data-bisho-feed-video="true"]').forEach((el) => {
          try {
            (el as HTMLVideoElement).muted = true;
          } catch {}
        });
      }
    }
    this._muteListeners.forEach((fn) => fn());
  }

  setMuted(muted: boolean): void {
    const effective = this._watchPartyAudioActive ? true : muted;
    if (this._isMuted === effective) return;
    this._isMuted = effective;
    this._muteListeners.forEach((fn) => fn());
  }

  toggleMuted(): boolean {
    if (this._watchPartyAudioActive) {
      // Keep feed muted while Watch Party audio is active so two audio tracks never clash
      this._isMuted = true;
      this._muteListeners.forEach((fn) => fn());
      return true;
    }
    this.setMuted(!this._isMuted);
    return this._isMuted;
  }

  subscribeMute(fn: Listener): () => void {
    this._muteListeners.add(fn);
    return () => {
      this._muteListeners.delete(fn);
    };
  }

  get activePlayerId(): string | null {
    return this._activePlayerId;
  }

  claimActive(playerId: string): void {
    if (this._activePlayerId === playerId) return;
    this._activePlayerId = playerId;
    this._activeListeners.forEach((fn) => fn());
  }

  releaseActive(playerId: string): void {
    if (this._activePlayerId !== playerId) return;
    this._activePlayerId = null;
    this._activeListeners.forEach((fn) => fn());
  }

  pauseAll(): void {
    if (this._activePlayerId !== null) {
      this._activePlayerId = null;
      this._activeListeners.forEach((fn) => fn());
    }
    if (typeof document !== 'undefined') {
      document.querySelectorAll('video[data-bisho-feed-video="true"]').forEach((el) => {
        const vid = el as HTMLVideoElement;
        if (!vid.paused) {
          try {
            vid.pause();
          } catch {}
        }
      });
    }
  }

  subscribeActive(fn: Listener): () => void {
    this._activeListeners.add(fn);
    return () => {
      this._activeListeners.delete(fn);
    };
  }

  setOverlayBlocking(sourceKey: string, blocked: boolean): void {
    const prevBlocked = this._blockingOverlays.size > 0;
    if (blocked) {
      this._blockingOverlays.add(sourceKey);
    } else {
      this._blockingOverlays.delete(sourceKey);
    }
    const nextBlocked = this._blockingOverlays.size > 0;
    if (nextBlocked) {
      this.pauseAll();
    }
    if (prevBlocked !== nextBlocked) {
      this._blockListeners.forEach((fn) => fn());
    }
  }

  get isOverlayBlocked(): boolean {
    return this._blockingOverlays.size > 0;
  }

  subscribeBlock(fn: Listener): () => void {
    this._blockListeners.add(fn);
    return () => {
      this._blockListeners.delete(fn);
    };
  }

  saveFeedScrollTop(scrollTop: number): void {
    if (Number.isFinite(scrollTop) && scrollTop >= 0) {
      this._returnFeedScrollTop = scrollTop;
    }
  }

  consumeFeedScrollTop(): number | null {
    const val = this._returnFeedScrollTop;
    this._returnFeedScrollTop = null;
    return val;
  }

  // Seamless handoff from Home Feed video -> Full-screen Reels player
  setPendingReelHandoff(handoff: Omit<PendingReelHandoff, 'createdAt'>): void {
    if (typeof handoff.feedScrollTop === 'number' && Number.isFinite(handoff.feedScrollTop)) {
      this._returnFeedScrollTop = Math.max(0, handoff.feedScrollTop);
    }
    const entry: PendingReelHandoff = {
      ...handoff,
      createdAt: Date.now(),
    };
    this._pendingHandoff = entry;
    this.pauseAll();
    this._handoffListeners.forEach((fn) => fn(entry));
  }

  peekPendingReelHandoff(): PendingReelHandoff | null {
    if (!this._pendingHandoff) return null;
    // Expire stale handoffs after 15 seconds
    if (Date.now() - this._pendingHandoff.createdAt > 15000) {
      this._pendingHandoff = null;
      return null;
    }
    return this._pendingHandoff;
  }

  consumeSeekTimeForReel(reelId: string, videoUrl?: string | null): { currentTime: number; isMuted: boolean } | null {
    const pending = this.peekPendingReelHandoff();
    if (!pending) return null;

    const cleanTargetId = String(reelId || '').trim();
    const cleanPendingId = String(pending.id || '').trim();
    const cleanTargetUrl = String(videoUrl || '').trim();
    const cleanPendingUrl = String(pending.videoUrl || '').trim();

    const idMatches = Boolean(cleanTargetId && cleanPendingId && cleanTargetId === cleanPendingId);
    const urlMatches = Boolean(cleanTargetUrl && cleanPendingUrl && cleanTargetUrl === cleanPendingUrl);

    if (!idMatches && !urlMatches) return null;

    const result = {
      currentTime: Number.isFinite(pending.currentTime) ? Math.max(0, pending.currentTime) : 0,
      isMuted: pending.isMuted,
    };
    this._pendingHandoff = null;
    return result;
  }

  subscribeHandoff(fn: (handoff: PendingReelHandoff) => void): () => void {
    this._handoffListeners.add(fn);
    return () => {
      this._handoffListeners.delete(fn);
    };
  }
}

export const feedVideoCoordinator = new FeedVideoCoordinator();
