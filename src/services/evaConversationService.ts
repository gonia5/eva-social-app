import { normalizeMessage, normalizeUser } from '../lib/normalize';
import { isNotificationPayload } from '../lib/chatUtils';
import { stripBase64Url } from './cloudinaryService';
import { EvaChatMessage, EvaUser } from '../types';

export const CHAT_PAGE_SIZE = 25;
export const INBOX_CONVERSATION_LIMIT = 20;
export const MAX_MEMORY_MESSAGES_PER_CHAT = 120;

const INBOX_PREVIEW_SCAN_LIMIT = 160;

/**
 * Anti-bloat guard: guarantees raw Base64 audio/media blobs are NEVER written
 * into Supabase message rows.
 */
function sanitizeDatabaseMessageText(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^data:(audio|video|application)\//i.test(trimmed)) {
    return '🎙️ رسالة صوتية';
  }
  return trimmed.slice(0, 4000);
}

export function buildDirectConversationId(userA: string, userB: string): string {
  return [String(userA).trim(), String(userB).trim()].sort().join('_');
}

export interface PersistEvaMessageParams {
  client: any;
  senderId: string;
  receiverId: string;
  text: string;
  isVoiceNote?: boolean;
  storageAudioUrl?: string | null;
}

export interface PersistedMessageResult {
  id: string;
  createdAt: string;
}

/**
 * Persists a single lightweight text-only message between a user and EVA's
 * official account (run.egg@gmail.com) into Supabase (`eva_messages` with
 * automatic `messages` fallback). NEVER stores Base64 audio.
 */
export async function persistEvaConversationMessage({
  client,
  senderId,
  receiverId,
  text,
  isVoiceNote = false,
  storageAudioUrl = null,
}: PersistEvaMessageParams): Promise<PersistedMessageResult | null> {
  if (!client || !senderId || !receiverId) return null;
  const cleanSender = String(senderId).trim();
  const cleanReceiver = String(receiverId).trim();
  if (!cleanSender || !cleanReceiver || cleanSender === cleanReceiver) return null;

  const safeText = sanitizeDatabaseMessageText(text);
  if (!safeText) return null;

  const safeStorageUrl =
    storageAudioUrl &&
    typeof storageAudioUrl === 'string' &&
    /^https?:\/\//i.test(storageAudioUrl.trim())
      ? storageAudioUrl.trim()
      : null;

  const createdAt = new Date().toISOString();
  const conversationId = buildDirectConversationId(cleanSender, cleanReceiver);

  const basePayload: Record<string, any> = {
    sender_id: cleanSender,
    receiver_id: cleanReceiver,
    content: safeText,
    created_at: createdAt,
  };

  // Use ONLY schema-confirmed columns on `eva_messages` (no `media_url` or `message_type`)
  const extendedPayload: Record<string, any> = {
    ...basePayload,
    text: safeText,
    conversation_id: conversationId,
    is_read: false,
  };

  const tryInsert = async (table: 'eva_messages' | 'messages', payload: Record<string, any>) => {
    const { data, error } = await client
      .from(table)
      .insert([payload])
      .select('id, created_at')
      .maybeSingle();
    if (error) return null;
    return {
      id: String(data?.id || `${table}_${Date.now()}`),
      createdAt: String(data?.created_at || createdAt),
    };
  };

  try {
    // 1. Primary table: eva_messages (extended -> minimal)
    const primary = await tryInsert('eva_messages', extendedPayload);
    if (primary) return primary;

    const primaryMinimal = await tryInsert('eva_messages', basePayload);
    if (primaryMinimal) return primaryMinimal;

    // 2. Fallback table: messages
    const secondary = await tryInsert('messages', extendedPayload);
    if (secondary) return secondary;

    const secondaryMinimal = await tryInsert('messages', basePayload);
    if (secondaryMinimal) return secondaryMinimal;
  } catch (err) {
    console.warn('persistEvaConversationMessage note:', err);
  }

  return null;
}

export interface PaginatedMessagesResult {
  messages: EvaChatMessage[];
  hasMore: boolean;
  sourceTable: 'eva_messages' | 'messages' | null;
}

/**
 * Strictly paginated conversation fetcher:
 * Fetches ONLY `limit` (default 25) messages using `order('created_at', { ascending: false }).limit(limit)`,
 * optionally older than `beforeCreatedAt`, then reverses to chronological order for display.
 */
export async function fetchPaginatedDirectMessages({
  client,
  myId,
  partnerId,
  isGroup = false,
  limit = CHAT_PAGE_SIZE,
  beforeCreatedAt = null,
}: {
  client: any;
  myId: string;
  partnerId: string;
  isGroup?: boolean;
  limit?: number;
  beforeCreatedAt?: string | null;
}): Promise<PaginatedMessagesResult> {
  if (!client || !myId || !partnerId) {
    return { messages: [], hasMore: false, sourceTable: null };
  }

  const safeMyId = String(myId).trim();
  const safePartnerId = String(partnerId).trim();
  const orClause = isGroup
    ? `receiver_id.eq.${safePartnerId}`
    : `and(sender_id.eq.${safeMyId},receiver_id.eq.${safePartnerId}),and(sender_id.eq.${safePartnerId},receiver_id.eq.${safeMyId})`;

  const queryTable = async (table: 'eva_messages' | 'messages') => {
    let query = client
      .from(table)
      .select('*')
      .or(orClause)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (beforeCreatedAt) {
      query = query.lt('created_at', beforeCreatedAt);
    }

    const { data, error } = await query;
    if (error || !Array.isArray(data)) return null;
    return data;
  };

  try {
    const evaRows = await queryTable('eva_messages');
    if (evaRows && evaRows.length > 0) {
      const normalized = evaRows
        .map(normalizeMessage)
        .filter((m) => !isNotificationPayload(m.text))
        .reverse();
      return {
        messages: normalized,
        hasMore: evaRows.length >= limit,
        sourceTable: 'eva_messages',
      };
    }

    const msgRows = await queryTable('messages');
    if (msgRows && msgRows.length > 0) {
      const normalized = msgRows
        .map(normalizeMessage)
        .filter((m) => !isNotificationPayload(m.text))
        .reverse();
      return {
        messages: normalized,
        hasMore: msgRows.length >= limit,
        sourceTable: 'messages',
      };
    }
  } catch (err) {
    console.warn('fetchPaginatedDirectMessages error:', err);
  }

  return { messages: [], hasMore: false, sourceTable: null };
}

export interface InboxConversationPreview {
  partnerId: string;
  user: EvaUser;
  lastMessage: EvaChatMessage;
  hasUnread: boolean;
  unreadCount: number;
  unreadMessages: EvaChatMessage[];
}

/**
 * Lightweight paginated inbox preview fetcher:
 * Scans only the most recent message headers (never full histories),
 * extracts ONLY the top `limit` (default 20) active conversations sorted by most recent activity,
 * resolves only those partner profiles (avatar + name), and collects unread incoming messages
 * per partner for exact unread counts.
 */
export async function fetchLightweightInboxPreviews({
  client,
  userId,
  limit = INBOX_CONVERSATION_LIMIT,
  excludePartnerIds,
}: {
  client: any;
  userId: string;
  limit?: number;
  excludePartnerIds?: Set<string>;
}): Promise<InboxConversationPreview[]> {
  if (!client || !userId) return [];
  const safeUserId = String(userId).trim();

  const previewColumns =
    'id, sender_id, receiver_id, content, text, created_at, is_read, conversation_id';

  const fetchPreviewRows = async (table: 'eva_messages' | 'messages') => {
    let res = await client
      .from(table)
      .select(previewColumns)
      .or(`sender_id.eq.${safeUserId},receiver_id.eq.${safeUserId}`)
      .order('created_at', { ascending: false })
      .limit(INBOX_PREVIEW_SCAN_LIMIT);

    if (res.error) {
      res = await client
        .from(table)
        .select('id, sender_id, receiver_id, content, created_at, is_read')
        .or(`sender_id.eq.${safeUserId},receiver_id.eq.${safeUserId}`)
        .order('created_at', { ascending: false })
        .limit(INBOX_PREVIEW_SCAN_LIMIT);
    }

    return !res.error && Array.isArray(res.data) ? res.data : [];
  };

  const fetchUnreadIncomingRows = async (table: 'eva_messages' | 'messages') => {
    let res = await client
      .from(table)
      .select(previewColumns)
      .eq('receiver_id', safeUserId)
      .eq('is_read', false)
      .order('created_at', { ascending: false })
      .limit(200);

    if (res.error) {
      res = await client
        .from(table)
        .select('id, sender_id, receiver_id, content, created_at, is_read')
        .eq('receiver_id', safeUserId)
        .eq('is_read', false)
        .order('created_at', { ascending: false })
        .limit(200);
    }

    return !res.error && Array.isArray(res.data) ? res.data : [];
  };

  try {
    let activeTable: 'eva_messages' | 'messages' = 'eva_messages';
    let rows = await fetchPreviewRows('eva_messages');
    if (rows.length === 0) {
      const msgRows = await fetchPreviewRows('messages');
      if (msgRows.length > 0) {
        activeTable = 'messages';
        rows = msgRows;
      }
    }

    const unreadRows = await fetchUnreadIncomingRows(activeTable);
    if (rows.length === 0 && unreadRows.length === 0) return [];

    // Group unread incoming messages per partner (deduplicated by message id)
    const unreadByPartner = new Map<string, EvaChatMessage[]>();
    const seenUnreadIds = new Set<string>();
    const addUnreadForPartner = (partnerId: string, msg: EvaChatMessage) => {
      const msgId = String(msg.id || '').trim();
      if (!msgId || seenUnreadIds.has(msgId)) return;
      seenUnreadIds.add(msgId);
      const list = unreadByPartner.get(partnerId) || [];
      list.push(msg);
      unreadByPartner.set(partnerId, list);
    };

    for (const raw of unreadRows) {
      const msg = normalizeMessage(raw);
      if (isNotificationPayload(msg.text)) continue;

      const sender = String(msg.senderId || raw.sender_id || '').trim();
      const receiver = String(msg.receiverId || raw.receiver_id || '').trim();
      if (
        !sender ||
        sender === safeUserId ||
        receiver !== safeUserId ||
        sender === 'undefined' ||
        sender === 'null' ||
        sender.startsWith('group_') ||
        excludePartnerIds?.has(sender)
      ) {
        continue;
      }
      addUnreadForPartner(sender, msg);
    }

    // Because rows are sorted DESC by created_at, the first row seen per partner IS their latest message
    const latestByPartner = new Map<string, EvaChatMessage>();
    for (const raw of rows) {
      const msg = normalizeMessage(raw);
      if (isNotificationPayload(msg.text)) continue;

      const sender = String(msg.senderId || raw.sender_id || '').trim();
      const receiver = String(msg.receiverId || raw.receiver_id || '').trim();
      if (!sender || !receiver) continue;

      const partnerId = sender === safeUserId ? receiver : sender;
      if (
        !partnerId ||
        partnerId === safeUserId ||
        partnerId === 'undefined' ||
        partnerId === 'null' ||
        partnerId.startsWith('group_') ||
        excludePartnerIds?.has(partnerId)
      ) {
        continue;
      }

      if (sender !== safeUserId && receiver === safeUserId && !msg.isRead) {
        addUnreadForPartner(partnerId, msg);
      }

      if (!latestByPartner.has(partnerId) && latestByPartner.size < limit) {
        latestByPartner.set(partnerId, msg);
      }
    }

    // Ensure any partner with unread incoming messages is included even if outside recent scan window
    for (const [partnerId, unreadList] of unreadByPartner.entries()) {
      if (!latestByPartner.has(partnerId) && unreadList.length > 0) {
        latestByPartner.set(partnerId, unreadList[0]);
      }
    }

    const partnerIds = Array.from(latestByPartner.keys());
    if (partnerIds.length === 0) return [];

    // Fetch lightweight profile fields for ONLY those active partners
    const [evaUsersRes, profilesRes] = await Promise.allSettled([
      client
        .from('eva_users')
        .select('id, username, handle, avatar, avatar_url, level, email, bio, created_at')
        .in('id', partnerIds),
      client
        .from('profiles')
        .select('id, username, avatar_url')
        .in('id', partnerIds),
    ]);

    const profileMap = new Map<string, any>();
    if (profilesRes.status === 'fulfilled' && Array.isArray(profilesRes.value.data)) {
      for (const p of profilesRes.value.data) {
        if (p?.id) profileMap.set(String(p.id), p);
      }
    }
    if (evaUsersRes.status === 'fulfilled' && Array.isArray(evaUsersRes.value.data)) {
      for (const u of evaUsersRes.value.data) {
        if (u?.id) {
          const prev = profileMap.get(String(u.id)) || {};
          profileMap.set(String(u.id), { ...prev, ...u });
        }
      }
    }

    const previews: InboxConversationPreview[] = [];
    for (const partnerId of partnerIds) {
      const lastMessage = latestByPartner.get(partnerId)!;
      const rawProfile = profileMap.get(partnerId);
      const user = normalizeUser(
        rawProfile
          ? {
              ...rawProfile,
              id: partnerId,
              avatar: stripBase64Url(rawProfile.avatar || rawProfile.avatar_url || '') || undefined,
            }
          : {
              id: partnerId,
              username: 'مستخدم EVA',
              handle: `@user_${partnerId.slice(0, 6)}`,
            }
      );

      const unreadMessages = unreadByPartner.get(partnerId) || [];
      const unreadCount = unreadMessages.length;
      const hasUnread = unreadCount > 0;

      previews.push({
        partnerId,
        user,
        lastMessage,
        hasUnread,
        unreadCount,
        unreadMessages,
      });
    }

    return previews.sort(
      (a, b) =>
        new Date(b.lastMessage.createdAt || 0).getTime() -
        new Date(a.lastMessage.createdAt || 0).getTime()
    );
  } catch (err) {
    console.warn('fetchLightweightInboxPreviews error:', err);
    return [];
  }
}
