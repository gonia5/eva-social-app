export type WatchPartyMediaType = 'youtube' | 'direct';

export interface ActiveWatchPartyRoom {
  roomId: string;
  chatId: string;
  isGroup: boolean;
  hostId: string;
  hostName: string;
  hostAvatar?: string;
  participantIds: string[];
  url: string;
  mediaType: WatchPartyMediaType;
  videoId?: string;
  title?: string;
  thumbnail?: string;
  channelName?: string;
  currentTime: number;
  isPlaying: boolean;
  updatedAt: number;
  viewerIds: string[];
  viewerCount: number;
  maxViewers: number;
}

export interface WatchPartyRemindPayload {
  roomId: string;
  chatId: string;
  isGroup: boolean;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  recipientIds: string[];
  url: string;
  mediaType: WatchPartyMediaType;
  videoId?: string;
  title?: string;
  thumbnail?: string;
  channelName?: string;
  currentTime: number;
  isPlaying: boolean;
  sentAt: number;
}

export const WATCH_PARTY_GLOBAL_CHANNEL = 'bisho-watch-rooms-realtime';
export const WATCH_PARTY_MAX_VIEWERS = 30;
export const WATCH_PARTY_REMIND_COOLDOWN_SEC = 15;
export const WATCH_PARTY_AUTO_JOIN_EVENT = 'bisho_watch_auto_join';
const PENDING_AUTO_JOIN_STORAGE_KEY = 'bisho_pending_auto_join_watch_room';

let watchPartiesTableUnavailable = false;

export function isWatchPartiesTableSupported(): boolean {
  return !watchPartiesTableUnavailable;
}

function isMissingWatchPartiesTableError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('watch_parties') && (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('not found'))
  );
}

/**
 * Canonical Watch Party room identifier matching DirectChatView's `convId`:
 * - Group chat: `groupId`
 * - 1:1 Direct chat: sorted `[userA, userB].sort().join('_')`
 */
export function buildWatchRoomId(
  myId: string,
  targetId: string,
  isGroup: boolean
): string {
  const cleanTarget = String(targetId || '').trim();
  if (!cleanTarget) return '';
  if (isGroup) return cleanTarget;
  const cleanMe = String(myId || '').trim();
  if (!cleanMe) return cleanTarget;
  return [cleanMe, cleanTarget].sort().join('_');
}

/**
 * Computes the current extrapolated playback timestamp in seconds for a live room.
 */
export function computeSyncedRoomTime(
  room: Pick<ActiveWatchPartyRoom, 'currentTime' | 'isPlaying' | 'updatedAt'>
): number {
  const baseTime = Math.max(0, Number(room.currentTime) || 0);
  if (!room.isPlaying || !room.updatedAt) return baseTime;
  const elapsedSec = Math.max(0, (Date.now() - Number(room.updatedAt)) / 1000);
  return baseTime + Math.min(elapsedSec, 600);
}

/**
 * Checks whether an active Watch Party room belongs to the signed-in user's chats/groups.
 */
export function isWatchRoomRelevantToUser(
  room: ActiveWatchPartyRoom | null | undefined,
  currentUserId: string,
  groupIds?: Set<string>
): boolean {
  if (!room || !room.roomId || !currentUserId) return false;
  const myId = String(currentUserId).trim();
  if (!myId) return false;

  if (String(room.hostId) === myId) return true;
  if (Array.isArray(room.viewerIds) && room.viewerIds.some((id) => String(id) === myId)) {
    return true;
  }
  if (Array.isArray(room.participantIds) && room.participantIds.some((id) => String(id) === myId)) {
    return true;
  }
  if (room.isGroup && groupIds?.has(String(room.roomId))) {
    return true;
  }
  // 1:1 room ID format is `${idA}_${idB}`
  if (!room.isGroup && room.roomId.includes('_')) {
    const parts = room.roomId.split('_');
    if (parts.includes(myId)) return true;
  }
  return false;
}

/**
 * Explicit opt-in handoff used ONLY when the user clicks an "انضمام" button
 * (from Chats List or from a live invitation toast). Never triggered on normal row clicks.
 */
export function requestAutoJoinWatchPartyForChat(roomId: string): void {
  const cleanRoomId = String(roomId || '').trim();
  if (!cleanRoomId) return;
  try {
    sessionStorage.setItem(
      PENDING_AUTO_JOIN_STORAGE_KEY,
      JSON.stringify({ roomId: cleanRoomId, ts: Date.now() })
    );
  } catch {}
  try {
    window.dispatchEvent(
      new CustomEvent(WATCH_PARTY_AUTO_JOIN_EVENT, {
        detail: { roomId: cleanRoomId },
      })
    );
  } catch {}
}

export function consumeAutoJoinWatchPartyForChat(roomId: string): boolean {
  const cleanRoomId = String(roomId || '').trim();
  if (!cleanRoomId) return false;
  try {
    const raw = sessionStorage.getItem(PENDING_AUTO_JOIN_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    const isFresh = parsed?.ts && Date.now() - Number(parsed.ts) < 15_000;
    if (isFresh && String(parsed?.roomId || '').trim() === cleanRoomId) {
      sessionStorage.removeItem(PENDING_AUTO_JOIN_STORAGE_KEY);
      return true;
    }
    if (!isFresh) {
      sessionStorage.removeItem(PENDING_AUTO_JOIN_STORAGE_KEY);
    }
  } catch {}
  return false;
}

export function normalizeWatchPartyRow(row: any): ActiveWatchPartyRoom | null {
  if (!row || typeof row !== 'object') return null;
  if (row.is_active === false) return null;

  const roomId = String(row.room_id || row.roomId || row.chat_id || row.chatId || '').trim();
  const url = String(row.video_url || row.url || '').trim();
  const hostId = String(row.host_id || row.hostId || '').trim();
  if (!roomId || !url || !hostId) return null;

  const updatedAtRaw = row.updated_at || row.updatedAt;
  const updatedAtMs =
    typeof updatedAtRaw === 'number'
      ? updatedAtRaw
      : updatedAtRaw
      ? Date.parse(String(updatedAtRaw)) || Date.now()
      : Date.now();

  // Stale DB orphan guard: ignore un-updated rooms older than 6 hours
  if (Date.now() - updatedAtMs > 6 * 60 * 60 * 1000) {
    return null;
  }

  const viewerIds = Array.isArray(row.viewer_ids)
    ? row.viewer_ids.map(String).filter(Boolean)
    : Array.isArray(row.viewerIds)
    ? row.viewerIds.map(String).filter(Boolean)
    : [hostId];

  const participantIds = Array.isArray(row.participant_ids)
    ? row.participant_ids.map(String).filter(Boolean)
    : Array.isArray(row.participantIds)
    ? row.participantIds.map(String).filter(Boolean)
    : [];

  return {
    roomId,
    chatId: String(row.chat_id || row.chatId || roomId),
    isGroup: Boolean(row.is_group ?? row.isGroup),
    hostId,
    hostName: String(row.host_name || row.hostName || 'صديقك').trim() || 'صديقك',
    hostAvatar: typeof (row.host_avatar ?? row.hostAvatar) === 'string'
      ? String(row.host_avatar ?? row.hostAvatar)
      : undefined,
    participantIds,
    url,
    mediaType: (row.media_type || row.mediaType) === 'direct' ? 'direct' : 'youtube',
    videoId: row.video_id || row.videoId || undefined,
    title: typeof row.title === 'string' ? row.title : undefined,
    thumbnail: typeof row.thumbnail === 'string' ? row.thumbnail : undefined,
    channelName: row.channel_name || row.channelName || undefined,
    currentTime: Math.max(0, Number(row.current_time ?? row.currentTime) || 0),
    isPlaying: Boolean(row.is_playing ?? row.isPlaying ?? true),
    updatedAt: updatedAtMs,
    viewerIds: Array.from(new Set(viewerIds)),
    viewerCount: Math.max(
      1,
      Number(row.viewer_count ?? row.viewerCount) || Math.max(1, viewerIds.length)
    ),
    maxViewers: Math.max(1, Number(row.max_viewers ?? row.maxViewers) || WATCH_PARTY_MAX_VIEWERS),
  };
}

export async function fetchActiveWatchPartiesFromDb(
  client: any
): Promise<ActiveWatchPartyRoom[]> {
  if (!client || watchPartiesTableUnavailable) return [];
  try {
    const cutoffIso = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
    const { data, error } = await client
      .from('watch_parties')
      .select('*')
      .eq('is_active', true)
      .gte('updated_at', cutoffIso)
      .order('updated_at', { ascending: false })
      .limit(50);

    if (error) {
      if (isMissingWatchPartiesTableError(error)) {
        watchPartiesTableUnavailable = true;
      }
      return [];
    }

    if (!Array.isArray(data)) return [];
    return data
      .map(normalizeWatchPartyRow)
      .filter((r): r is ActiveWatchPartyRoom => Boolean(r));
  } catch {
    return [];
  }
}

export async function upsertWatchPartyRoomDb(
  client: any,
  room: ActiveWatchPartyRoom
): Promise<void> {
  if (!client || watchPartiesTableUnavailable || !room?.roomId) return;
  try {
    const { error } = await client.from('watch_parties').upsert(
      {
        room_id: room.roomId,
        chat_id: room.chatId || room.roomId,
        is_group: Boolean(room.isGroup),
        host_id: room.hostId,
        host_name: room.hostName || 'صديقك',
        host_avatar: room.hostAvatar || null,
        participant_ids: room.participantIds || [],
        video_url: room.url,
        media_type: room.mediaType,
        video_id: room.videoId || null,
        title: room.title || null,
        thumbnail: room.thumbnail || null,
        channel_name: room.channelName || null,
        current_time: Math.max(0, Number(room.currentTime) || 0),
        is_playing: Boolean(room.isPlaying),
        viewer_ids: room.viewerIds || [room.hostId],
        viewer_count: Math.max(1, room.viewerCount || room.viewerIds?.length || 1),
        max_viewers: room.maxViewers || WATCH_PARTY_MAX_VIEWERS,
        is_active: true,
        updated_at: new Date(room.updatedAt || Date.now()).toISOString(),
      },
      { onConflict: 'room_id' }
    );
    if (error && isMissingWatchPartiesTableError(error)) {
      watchPartiesTableUnavailable = true;
    }
  } catch {}
}

export async function updateWatchPartyPlaybackDb(
  client: any,
  roomId: string,
  patch: Partial<{
    currentTime: number;
    isPlaying: boolean;
    viewerIds: string[];
    viewerCount: number;
  }>
): Promise<void> {
  if (!client || watchPartiesTableUnavailable || !roomId) return;
  try {
    const updateData: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (typeof patch.currentTime === 'number') {
      updateData.current_time = Math.max(0, patch.currentTime);
    }
    if (typeof patch.isPlaying === 'boolean') {
      updateData.is_playing = patch.isPlaying;
    }
    if (Array.isArray(patch.viewerIds)) {
      updateData.viewer_ids = patch.viewerIds;
      updateData.viewer_count = Math.max(1, patch.viewerCount ?? patch.viewerIds.length);
    }
    const { error } = await client
      .from('watch_parties')
      .update(updateData)
      .eq('room_id', roomId)
      .eq('is_active', true);
    if (error && isMissingWatchPartiesTableError(error)) {
      watchPartiesTableUnavailable = true;
    }
  } catch {}
}

export async function closeWatchPartyRoomDb(
  client: any,
  roomId: string
): Promise<void> {
  if (!client || watchPartiesTableUnavailable || !roomId) return;
  try {
    const { error } = await client
      .from('watch_parties')
      .delete()
      .eq('room_id', roomId);
    if (error) {
      if (isMissingWatchPartiesTableError(error)) {
        watchPartiesTableUnavailable = true;
        return;
      }
      // Fallback: mark inactive if DELETE policy isn't permitted
      await client
        .from('watch_parties')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('room_id', roomId);
    }
  } catch {}
}
