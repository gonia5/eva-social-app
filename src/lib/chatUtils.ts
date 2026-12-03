import { EvaChatMessage } from '../types';

/**
 * Checks if a message text is actually a JSON notification payload.
 */
export const isNotificationPayload = (text?: string | null): boolean => {
  if (!text) return false;
  return (
    text.includes('"isNotification"') ||
    text.includes('"actionType"') ||
    text.includes('"target_type"') ||
    text.includes('"targetType"') ||
    text.includes('"actor_id"') ||
    text.includes('"actor_name"') ||
    text.includes('like_reel') ||
    text.includes('like_post') ||
    text.includes('comment_reel') ||
    text.includes('comment_post')
  );
};

export const RUN_AI_REPLY_PREFIX = '[RUN_AI_REPLY]';

/**
 * Returns true if the message content is an in-chat Rin (@run) AI reply.
 */
export const isRunAiReply = (text?: string | null): boolean => {
  if (!text || typeof text !== 'string') return false;
  return text.trimStart().startsWith(RUN_AI_REPLY_PREFIX);
};

/**
 * Strips the leading [RUN_AI_REPLY] marker from a Rin AI reply for clean display.
 */
export const stripRunAiReplyPrefix = (text?: string | null): string => {
  if (!text || typeof text !== 'string') return '';
  const trimmedStart = text.trimStart();
  if (!trimmedStart.startsWith(RUN_AI_REPLY_PREFIX)) return text;
  return trimmedStart.slice(RUN_AI_REPLY_PREFIX.length).trimStart();
};

/**
 * Formats a [RUN_AI_REPLY] message for Inbox / Messages list previews.
 */
export const formatRunAiPreview = (text?: string | null): string => {
  const clean = stripRunAiReplyPrefix(text).trim();
  return clean ? `رين: ${clean}` : 'رين: ...';
};

/**
 * Detects an explicit @run or run@ mention (case-insensitive) while ignoring
 * email addresses like run.egg@gmail.com or unrelated words like "running".
 */
export const hasRunMention = (text?: string | null): boolean => {
  if (!text || typeof text !== 'string') return false;
  if (isRunAiReply(text)) return false;
  return /(?:^|[\s،,.:;!?؟()[\]{}"'«»\-])(?:@run|run@)(?=$|[\s،,.:;!?؟()[\]{}"'«»\-])/i.test(
    text
  );
};

/**
 * Parses shared media link or structured tag:
 * e.g., [EVA_SHARE:post:abc123] or [EVA_SHARE:reel:xyz789]
 * or https://domain/post/abc123 or /reel/xyz789
 */
export const parseSharedMedia = (
  text?: string | null
): { type: 'post' | 'reel'; id: string } | null => {
  if (!text || isNotificationPayload(text)) return null;

  // 1. Tag format: [EVA_SHARE:(post|reel):(id)]
  const tagMatch = text.match(/\[EVA_SHARE:(post|reel):([a-zA-Z0-9_\-]+)\]/i);
  if (tagMatch) {
    return {
      type: tagMatch[1].toLowerCase() as 'post' | 'reel',
      id: tagMatch[2],
    };
  }

  // 2. URL format: /(post|reel)/(id)
  const urlMatch = text.match(/\/(post|reel)\/([a-zA-Z0-9_\-]+)/i);
  if (urlMatch) {
    return {
      type: urlMatch[1].toLowerCase() as 'post' | 'reel',
      id: urlMatch[2],
    };
  }

  return null;
};

/**
 * Cleans corrupt notification payloads from localStorage to permanently
 * eliminate distorted blue notification bubbles in chat.
 */
export const cleanCorruptedChatStorage = () => {
  try {
    // 1. Clean main chat cache
    const chatCache = localStorage.getItem('eva_chat_cache');
    if (chatCache) {
      try {
        const msgs = JSON.parse(chatCache);
        if (Array.isArray(msgs)) {
          const filtered = msgs.filter(
            (m: any) => !isNotificationPayload(m?.text || m?.content)
          );
          if (filtered.length !== msgs.length) {
            localStorage.setItem('eva_chat_cache', JSON.stringify(filtered));
          }
        }
      } catch {}
    }

    // 2. Clean individual conversation caches
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('eva_local_chat_')) {
        try {
          const data = JSON.parse(localStorage.getItem(key) || '[]');
          if (Array.isArray(data)) {
            const filtered = data.filter(
              (m: any) => !isNotificationPayload(m?.text || m?.content)
            );
            if (filtered.length !== data.length) {
              localStorage.setItem(key, JSON.stringify(filtered));
            }
          }
        } catch {}
      }
    }
  } catch (err) {
    console.warn('Error cleaning corrupted chat storage:', err);
  }
};

export const GROUP_SYSTEM_EVENT_PREFIX = '__GROUP_EVENT__:';

export const formatGroupSystemEvent = (eventText: string): string => {
  const clean = String(eventText || '').trim();
  return clean ? `${GROUP_SYSTEM_EVENT_PREFIX}${clean}` : '';
};

export const parseGroupSystemEvent = (
  text?: string | null,
  messageType?: string | null
): string | null => {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (trimmed.startsWith(GROUP_SYSTEM_EVENT_PREFIX)) {
    const label = trimmed.slice(GROUP_SYSTEM_EVENT_PREFIX.length).trim();
    return label || null;
  }
  if (String(messageType || '').toLowerCase() === 'system' && trimmed) {
    return trimmed;
  }
  return null;
};

