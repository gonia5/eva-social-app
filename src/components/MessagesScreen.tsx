import React, { useState, useRef, useMemo, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useEva } from '../context/EvaContext';
import { useAppSync, buildTypingConversationId } from '../context/AppSyncContext';
import { EvaUser, EvaChatMessage } from '../types';
import { UserAvatar } from './UserAvatar';
import { UsernameHandle } from './UsernameHandle';
import {
  getUserDisplayName,
  sanitizeSearchQuery,
  scoreUserSearchMatch,
} from '../lib/usernameUtils';
import { getSupabaseClient, supabase, isValidUuid } from '../lib/supabase';
import { normalizeUser, normalizeMessage, getAvatarOrDefault, DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';
import {
  getStoryRingClass,
  STORY_RING_CUTOUT_CLASS,
  isStoryViewedLocal,
  useViewedStorySync,
} from '../lib/storyRing';
import {
  isNotificationPayload,
  parseSharedMedia,
  cleanCorruptedChatStorage,
  isRunAiReply,
  formatRunAiPreview,
  parseGroupSystemEvent,
} from '../lib/chatUtils';
import { GroupAvatar } from './GroupAvatar';
import { stripBase64Url } from '../services/cloudinaryService';
import {
  Search,
  MessageCircle,
  Pin,
  BellOff,
  PhoneOff,
  Trash2,
  UserPlus,
  Users,
  X,
  Camera as CameraIcon,
  Sparkles,
} from 'lucide-react';
import { EvaAIChat } from './EvaAIChat';
import { OfficialEvaBadge } from './OfficialEvaBadge';
import { requestAutoOpenCameraForChat } from './BishoCamera';
import { useEvaProfile } from '../context/EvaProfileContext';
import {
  fetchLightweightInboxPreviews,
  INBOX_CONVERSATION_LIMIT,
} from '../services/evaConversationService';
import {
  buildWatchRoomId,
  requestAutoJoinWatchPartyForChat,
} from '../services/watchPartyService';
import {
  CreateGroupModal,
  loadSavedGroupChats,
  saveGroupChatRecord,
  replaceSavedGroupChats,
  clearSavedGroupChats,
  removeGroupChatRecord,
  groupRecordToChatEntity,
  GroupChatRecord,
  MAX_GROUP_MEMBERS,
  MAX_GROUP_MEMBERS_WARNING,
  isMaxGroupMembersError,
} from './CreateGroupModal';

// NEW MODERN GROUP ICON
const ModernGroupIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
    <circle cx="9" cy="7" r="4"/>
    <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
    <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
  </svg>
);

const isImagePreviewUrl = (txt: string): boolean => {
  if (!txt) return false;
  const firstLine = txt.split('\n')[0].trim();
  if (isVideoPreviewUrl(firstLine)) return false;
  return (
    firstLine.startsWith('data:image/') ||
    firstLine.startsWith('blob:') ||
    firstLine.includes('supabase.co/storage/v1/object/public/chat_images') ||
    firstLine.includes('/storage/v1/object/public/chat_images') ||
    firstLine.includes('/storage/v1/object/public/chat_media') ||
    firstLine.includes('bisho_cam_photo_') ||
    (firstLine.includes('cloudinary.com') && !firstLine.includes('/video/upload/')) ||
    /\.(jpeg|jpg|gif|png|webp|avif|heic)([?#]|$)/i.test(firstLine)
  );
};

const isVideoPreviewUrl = (txt: string): boolean => {
  if (!txt) return false;
  const firstLine = txt.split('\n')[0].trim();
  if (firstLine.includes('/storage/v1/object/public/voices/')) return false;
  return (
    firstLine.startsWith('data:video/') ||
    firstLine.includes('#bisho_video') ||
    firstLine.includes('bisho_cam_video_') ||
    firstLine.includes('/video/upload/') ||
    /\.(mp4|webm|mov|m4v|ogv)([?#]|$)/i.test(firstLine)
  );
};

const isAudioPreviewUrl = (txt: string): boolean => {
  if (!txt) return false;
  const firstLine = txt.split('\n')[0].trim();
  if (isVideoPreviewUrl(firstLine)) return false;
  return (
    firstLine.startsWith('data:audio/') ||
    firstLine.includes('/storage/v1/object/public/voices/') ||
    /\.(mp3|m4a|wav|ogg|aac|opus)([?#]|$)/i.test(firstLine)
  );
};

const looksLikeRawMediaOrUrl = (txt: string): boolean => {
  if (!txt) return false;
  return (
    /^https?:\/\/\S+$/i.test(txt) ||
    /^blob:\S+$/i.test(txt) ||
    /^data:\S+$/i.test(txt) ||
    /^[a-z0-9_\-./]+\.(mp4|webm|mov|m4v|jpg|jpeg|png|webp|gif|mp3|m4a|wav|ogg)([?#]\S*)?$/i.test(txt)
  );
};

/**
 * Formats last message previews into clean human-readable Arabic labels
 * so raw filenames or storage URLs (e.g. ...93244258.mp4#sticker_money) never appear.
 */
const formatChatPreview = (lastMsg: EvaChatMessage | null | undefined): string => {
  if (!lastMsg) return '';
  const rawText = String(lastMsg.text || (lastMsg as any).content || '').trim();
  const rawMedia = String(lastMsg.mediaUrl || (lastMsg as any).media_url || '').trim();
  const msgType = String(
    (lastMsg as any).message_type || (lastMsg as any).messageType || ''
  ).toLowerCase();
  const combinedLower = `${rawText} ${rawMedia}`.toLowerCase();

  // 0. Group system events
  const systemEvent = parseGroupSystemEvent(rawText, msgType);
  if (systemEvent) {
    return systemEvent;
  }

  // 1. Voice / audio
  if (
    msgType === 'ai_voice_note' ||
    msgType === 'audio' ||
    msgType === 'voice' ||
    isAudioPreviewUrl(rawMedia) ||
    isAudioPreviewUrl(rawText)
  ) {
    return 'رسالة صوتية 🎤';
  }

  // 2. Rin (@run) AI reply
  if (isRunAiReply(rawText)) {
    return formatRunAiPreview(rawText);
  }

  // 3. Talking / video stickers (#sticker, sticker_money, /stickers/)
  if (
    msgType === 'sticker' ||
    combinedLower.includes('#sticker') ||
    combinedLower.includes('sticker_money') ||
    combinedLower.includes('/stickers/')
  ) {
    return 'ملصق ناطق 🎬';
  }

  // 4. Shared reels / posts
  const shared = parseSharedMedia(rawText);
  if (shared) {
    return shared.type === 'reel' ? 'مقطع Bishot ✦' : 'منشور 📷';
  }

  // 5. Video URL / video message
  if (msgType === 'video' || isVideoPreviewUrl(rawMedia) || isVideoPreviewUrl(rawText)) {
    return 'مقطع فيديو 🎬';
  }

  // 6. Image URL / photo
  if (msgType === 'image' || isImagePreviewUrl(rawMedia) || isImagePreviewUrl(rawText)) {
    return 'صورة 📷';
  }

  // 7. Generic media / raw URL guard
  if (rawMedia && (!rawText || looksLikeRawMediaOrUrl(rawText))) {
    return 'صورة 📷';
  }
  if (rawText && looksLikeRawMediaOrUrl(rawText)) {
    return rawText.includes('/storage/v1/object/public/') ? 'ملف وسائط 📎' : 'رابط 🔗';
  }

  return rawText;
};

// Function to insert a new member into 'conversation_participants' with 50-member cap check
export const addMemberToConversation = async (
  conversationId: string,
  userIdToAdd: string,
  role: 'admin' | 'member' = 'member',
  customClient?: any
) => {
  const client = customClient || supabase || getSupabaseClient();
  if (!client) throw new Error('Supabase client is not initialized');

  const { data, error } = await client
    .from('conversation_participants')
    .insert([
      {
        conversation_id: conversationId,
        user_id: userIdToAdd,
        role,
        joined_at: new Date().toISOString(),
      },
    ])
    .select()
    .single();

  if (error) {
    if (isMaxGroupMembersError(error)) {
      const capError = new Error(MAX_GROUP_MEMBERS_WARNING);
      (capError as any).code = 'MAX_GROUP_MEMBERS_REACHED';
      throw capError;
    }
    throw error;
  }
  return data;
};

export const MessagesScreen: React.FC = () => {
  const {
    currentUser,
    users,
    setUsers,
    conversations,
    setConversations,
    chatMessages,
    setChatMessages,
    openChatWithUser,
    markChatAsRead,
    isUserOnline,
    togglePinChat,
    isChatPinned,
    toggleMuteUser,
    isUserMuted,
    blockedUsers,
    showToast,
    supabaseConfig,
    activeTab,
    setActiveTab,
    activeChatId,
    activeChatUser,
    viewedProfileId,
    setViewedProfileId,
    allStories,
    setActiveStory,
  } = useEva();
  const { typingUsersByChat, clearUserTyping, activeWatchRooms } = useAppSync();
  useViewedStorySync();

  const { pathname } = useLocation();
  const isChatListActive =
    activeTab === 'chat' && !activeChatId && !activeChatUser && !viewedProfileId;

  const [searchQuery, setSearchQuery] = useState('');
  const [remoteSearchedUsers, setRemoteSearchedUsers] = useState<EvaUser[]>([]);
  const [isSelectUserModalOpen, setIsSelectUserModalOpen] = useState(false);
  const [isCreateGroupModalOpen, setIsCreateGroupModalOpen] = useState(false);
  const [groupChats, setGroupChats] = useState<GroupChatRecord[]>(() =>
    loadSavedGroupChats(currentUser?.id)
  );
  const [selectedChatUser, setSelectedChatUser] = useState<EvaUser | null>(null);
  const [activeContextMenuId, setActiveContextMenuId] = useState<string | null>(null);
  const [chatDeleteConfirmUser, setChatDeleteConfirmUser] = useState<EvaUser | null>(null);
  const {
    evaName,
    evaAvatar,
    hasCustomEvaAvatar,
    isOfficialEvaUser,
    isOfficialEvaAccount,
  } = useEvaProfile();
  const [evaBtnAvatarFailed, setEvaBtnAvatarFailed] = useState(false);
  const [isEvaAIChatOpen, setIsEvaAIChatOpen] = useState(false);
  const [aiTooltipMessage, setAiTooltipMessage] = useState<string | null>(null);
  const longPressTriggeredRef = useRef(false);
  const sessionStartTimeRef = useRef<number>(Date.now());
  const checkedAbsenceUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    setEvaBtnAvatarFailed(false);
  }, [evaAvatar]);

  // Force-clear tooltip on route/tab navigation or when leaving the chat list
  useEffect(() => {
    setAiTooltipMessage(null);
  }, [pathname, activeTab, isChatListActive]);

  // Strict cleanup on unmount
  useEffect(() => {
    return () => {
      setAiTooltipMessage(null);
    };
  }, []);

  const handleOpenEvaAIChat = () => {
    setAiTooltipMessage(null);
    setIsEvaAIChatOpen(true);
  };

  const handleEscapeFakeBanTooltip = () => {
    setAiTooltipMessage('وين هربت؟ تعا تعا كنت عم امزح معك.. جبان! 😂');
  };

  // Listen for Header "رين" AI button click to open Rin chat immediately
  useEffect(() => {
    const onOpenRin = () => {
      setAiTooltipMessage(null);
      setIsEvaAIChatOpen(true);
    };
    window.addEventListener('bisho:open-rin-chat', onOpenRin);
    return () => {
      window.removeEventListener('bisho:open-rin-chat', onOpenRin);
    };
  }, []);

  // Stale-While-Revalidate: Only skip initial loading skeleton if real cached conversations or groups exist for this user
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(() => {
    if (!currentUser?.id) return false;
    const hasCachedConvs = Array.isArray(conversations) && conversations.length > 0;
    const hasSavedGroups = Array.isArray(groupChats) && groupChats.length > 0;
    return !hasCachedConvs && !hasSavedGroups;
  });

  const getUserActiveStory = (userId: string) => {
    if (!Array.isArray(allStories)) return null;
    const now = new Date().getTime();
    return allStories.find((s: any) => {
      const uid = String(s.user_id || s.authorId || s.author?.id || '').trim();
      if (uid !== String(userId).trim()) return false;
      const createdAt = new Date(s.created_at || s.createdAt || 0).getTime();
      const ageHours = (now - createdAt) / (1000 * 60 * 60);
      return ageHours < 24;
    });
  };

  // Muted calls state
  const [mutedCallUserIds, setMutedCallUserIds] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(`eva_mutes_calls_${currentUser?.id}`) || '[]'));
    } catch {
      return new Set();
    }
  });

  // Deleted conversation user IDs
  const [deletedUserIds, setDeletedUserIds] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(`eva_deleted_chats_${currentUser?.id}`) || '[]'));
    } catch {
      return new Set();
    }
  });

  const chatLongPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastTrackedUserIdRef = useRef<string | null>(currentUser?.id ? String(currentUser.id) : null);
  const fetchRequestIdRef = useRef<number>(0);
  const removedGroupIdsRef = useRef<Set<string>>(new Set());
  const chatMessagesRef = useRef<EvaChatMessage[]>(chatMessages);
  useEffect(() => {
    chatMessagesRef.current = chatMessages;
  }, [chatMessages]);

  // Intentional on-demand user search (active ONLY when searchQuery is non-empty)
  useEffect(() => {
    const cleanQ = sanitizeSearchQuery(searchQuery).trim();
    const myUid = String(currentUser?.id || '').trim();
    if (!cleanQ || !myUid) {
      setRemoteSearchedUsers([]);
      return;
    }

    const client = supabase || getSupabaseClient(supabaseConfig);
    if (!client) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const escaped = cleanQ.replace(/[%_,()]/g, '');
        if (!escaped) {
          if (!cancelled) setRemoteSearchedUsers([]);
          return;
        }
        const [evaRes, profRes] = await Promise.allSettled([
          client
            .from('eva_users')
            .select('id, username, handle, avatar, avatar_url, level, email, bio, created_at')
            .neq('id', myUid)
            .or(`username.ilike.%${escaped}%,handle.ilike.%${escaped}%`)
            .limit(20),
          client
            .from('profiles')
            .select('id, username, full_name, avatar_url')
            .neq('id', myUid)
            .or(`username.ilike.%${escaped}%,full_name.ilike.%${escaped}%`)
            .limit(20),
        ]);

        if (cancelled) return;
        const mergedMap = new Map<string, EvaUser>();

        if (profRes.status === 'fulfilled' && Array.isArray(profRes.value?.data)) {
          for (const p of profRes.value.data) {
            if (!p?.id || String(p.id) === myUid) continue;
            mergedMap.set(
              String(p.id),
              normalizeUser({
                ...p,
                id: String(p.id),
                username: p.full_name || p.username || 'عضو',
                handle: p.username ? `@${String(p.username).replace(/^@/, '')}` : undefined,
                avatar: stripBase64Url(p.avatar_url || '') || undefined,
              })
            );
          }
        }
        if (evaRes.status === 'fulfilled' && Array.isArray(evaRes.value?.data)) {
          for (const u of evaRes.value.data) {
            if (!u?.id || String(u.id) === myUid) continue;
            const prev = mergedMap.get(String(u.id));
            const normalized = normalizeUser({
              ...u,
              id: String(u.id),
              avatar: stripBase64Url(u.avatar || u.avatar_url || prev?.avatar || '') || undefined,
            });
            mergedMap.set(String(u.id), prev ? { ...prev, ...normalized } : normalized);
          }
        }

        setRemoteSearchedUsers(Array.from(mergedMap.values()));
      } catch {
        if (!cancelled) setRemoteSearchedUsers([]);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, currentUser?.id, supabaseConfig]);

  // Safe timestamp parser that never returns NaN
  const getSafeTimestamp = (dateVal?: any): number => {
    if (!dateVal) return 0;
    const parsed = new Date(dateVal).getTime();
    return Number.isNaN(parsed) ? 0 : parsed;
  };

  // Auto-clean any corrupted notification payloads from local storage on mount
  useEffect(() => {
    cleanCorruptedChatStorage();
  }, []);

  // Trigger C: Absent for 24+ hours before returning to the app
  useEffect(() => {
    const userId = currentUser?.id;
    if (!userId) {
      checkedAbsenceUserIdRef.current = null;
      return;
    }

    const lastSeenKey = `eva_last_seen_at_${userId}`;
    const ONE_DAY_MS = 24 * 60 * 60 * 1000;

    if (isChatListActive && checkedAbsenceUserIdRef.current !== String(userId)) {
      checkedAbsenceUserIdRef.current = String(userId);
      try {
        const storedLastSeen = localStorage.getItem(lastSeenKey);
        const referenceStr = storedLastSeen || currentUser?.lastActiveAt;
        const referenceMs = referenceStr ? Date.parse(referenceStr) : NaN;
        if (Number.isFinite(referenceMs) && Date.now() - referenceMs >= ONE_DAY_MS) {
          setAiTooltipMessage((prev) =>
            prev ?? 'عاش من شافك! وين كنت غاطس؟ فكرتك حذفت التطبيق وارتحنا 🙄'
          );
        }
        localStorage.setItem(lastSeenKey, new Date().toISOString());
      } catch {
        // Ignore storage errors
      }
    }

    const updateLastSeen = () => {
      try {
        localStorage.setItem(lastSeenKey, new Date().toISOString());
      } catch {}
    };

    const heartbeatId = window.setInterval(updateLastSeen, 5 * 60 * 1000);
    window.addEventListener('beforeunload', updateLastSeen);
    return () => {
      window.clearInterval(heartbeatId);
      window.removeEventListener('beforeunload', updateLastSeen);
      setAiTooltipMessage(null);
    };
  }, [currentUser?.id, currentUser?.lastActiveAt, isChatListActive]);

  // Trigger B: Lonely / no incoming messages received for 1+ hour
  useEffect(() => {
    const userId = currentUser?.id;
    if (!userId || !isChatListActive) {
      setAiTooltipMessage(null);
      return;
    }

    const ONE_HOUR_MS = 60 * 60 * 1000;
    const lastIncomingKey = `eva_last_incoming_msg_at_${userId}`;
    const lonelyShownKey = `eva_lonely_tooltip_at_${userId}`;

    // Find latest incoming message timestamp from another user
    let latestIncomingMs = 0;
    if (Array.isArray(chatMessages)) {
      for (const m of chatMessages) {
        if (!m) continue;
        const sender = String((m as any).senderId || (m as any).sender_id || '').trim();
        if (!sender || sender === String(userId).trim()) continue;
        const ts = Date.parse(String((m as any).createdAt || (m as any).created_at || ''));
        if (Number.isFinite(ts) && ts > latestIncomingMs) {
          latestIncomingMs = ts;
        }
      }
    }

    try {
      const storedIncoming = Number(localStorage.getItem(lastIncomingKey) || 0);
      if (latestIncomingMs > storedIncoming) {
        localStorage.setItem(lastIncomingKey, String(latestIncomingMs));
      } else if (Number.isFinite(storedIncoming) && storedIncoming > latestIncomingMs) {
        latestIncomingMs = storedIncoming;
      }
    } catch {}

    const checkLonelyTrigger = () => {
      if (isEvaAIChatOpen || !isChatListActive) return;
      const now = Date.now();
      const baselineMs = latestIncomingMs > 0 ? latestIncomingMs : sessionStartTimeRef.current;

      if (now - baselineMs >= ONE_HOUR_MS) {
        try {
          const lastShown = Number(localStorage.getItem(lonelyShownKey) || 0);
          if (Number.isFinite(lastShown) && now - lastShown < ONE_HOUR_MS) {
            return;
          }
          localStorage.setItem(lonelyShownKey, String(now));
        } catch {}

        setAiTooltipMessage((prev) =>
          prev ?? 'شو؟ قاعد لحالك ومحد عم يعبرك؟ يا حرام.. تعا احكي معي بلكي بتسلى فيك شوي 😒'
        );
      }
    };

    checkLonelyTrigger();
    const intervalId = window.setInterval(checkLonelyTrigger, 60 * 1000);
    return () => {
      window.clearInterval(intervalId);
      setAiTooltipMessage(null);
    };
  }, [currentUser?.id, chatMessages, isEvaAIChatOpen, isChatListActive]);

  // Fetch conversations and user profiles from Supabase (Chats First + LEFT JOIN Messages + Realtime)
  useEffect(() => {
    let isMounted = true;
    const client = supabase || getSupabaseClient(supabaseConfig);

    // Immediately clear state if currentUser is null to prevent data leaks between accounts
    if (!currentUser?.id) {
      lastTrackedUserIdRef.current = null;
      fetchRequestIdRef.current += 1;
      removedGroupIdsRef.current.clear();
      setGroupChats([]);
      setConversations([]);
      setChatMessages([]);
      setRemoteSearchedUsers([]);
      setSearchQuery('');
      setMutedCallUserIds(new Set());
      setDeletedUserIds(new Set());
      setSelectedChatUser(null);
      setActiveContextMenuId(null);
      setChatDeleteConfirmUser(null);
      setIsCreateGroupModalOpen(false);
      setIsSelectUserModalOpen(false);
      setIsEvaAIChatOpen(false);
      setIsInitialLoading(false);
      clearSavedGroupChats();
      return;
    }

    // Immediately reset local & user-scoped state whenever the active user ID changes
    const incomingUidStr = String(currentUser.id);
    if (lastTrackedUserIdRef.current !== incomingUidStr) {
      lastTrackedUserIdRef.current = incomingUidStr;
      fetchRequestIdRef.current += 1;
      removedGroupIdsRef.current.clear();
      setGroupChats(loadSavedGroupChats(incomingUidStr));
      setConversations([]);
      setChatMessages([]);
      setRemoteSearchedUsers([]);
      setSearchQuery('');
      setSelectedChatUser(null);
      setActiveContextMenuId(null);
      setChatDeleteConfirmUser(null);
      setIsCreateGroupModalOpen(false);
      setIsSelectUserModalOpen(false);
      setIsEvaAIChatOpen(false);
      setIsInitialLoading(true);
      try {
        setMutedCallUserIds(
          new Set(JSON.parse(localStorage.getItem(`eva_mutes_calls_${incomingUidStr}`) || '[]'))
        );
      } catch {
        setMutedCallUserIds(new Set());
      }
      try {
        setDeletedUserIds(
          new Set(JSON.parse(localStorage.getItem(`eva_deleted_chats_${incomingUidStr}`) || '[]'))
        );
      } catch {
        setDeletedUserIds(new Set());
      }
    }

    const fetchChats = async () => {
      if (!currentUser?.id || !client) {
        setGroupChats([]);
        setConversations([]);
        setChatMessages([]);
        setIsInitialLoading(false);
        return;
      }

      // Increment request sequence ID to prevent stale fetchChats promises from overwriting newer Realtime state
      const currentRequestId = ++fetchRequestIdRef.current;

      try {
        // 1. Primary Step: Query 'conversation_participants' for currentUser.id to get all conversation_ids
        //    Then fetch those groups from 'conversations' using a LEFT JOIN on 'messages' (or separate query)
        //    so groups with ZERO messages are NEVER filtered out or hidden.
        const groupMap = new Map<string, any>();

        const myConvParts = isValidUuid(currentUser.id)
          ? (
              await client
                .from('conversation_participants')
                .select('conversation_id, user_id, role, joined_at')
                .eq('user_id', currentUser.id)
            ).data
          : [];

        const participantConvIds = Array.from(
          new Set(
            (myConvParts || [])
              .map((r: any) => String(r.conversation_id || ''))
              .filter((cid) => Boolean(cid) && !removedGroupIdsRef.current.has(cid))
          )
        );

        // Fetch those conversations via LEFT JOIN on messages (never !inner on messages)
        if (participantConvIds.length > 0) {
          let { data: convRows, error: convErr } = await client
            .from('conversations')
            .select(`
              *,
              messages(id, content, created_at, sender_id)
            `)
            .in('id', participantConvIds);

          if (convErr) {
            const plainConvs = await client
              .from('conversations')
              .select('*')
              .in('id', participantConvIds);
            convRows = plainConvs.data;
          }

          (convRows || []).forEach((g: any) => {
            if (g?.id && (g.type === 'group' || g.name || g.group_name || !g.partner_id)) {
              const matchingPart = (myConvParts || []).find(
                (p: any) => String(p.conversation_id) === String(g.id)
              );
              groupMap.set(String(g.id), {
                ...g,
                joined_at: matchingPart?.joined_at || g.joined_at || g.created_at,
              });
            }
          });

          // Check 'chats' fallback table for any IDs in participantConvIds not yet resolved
          const unresolvedIds = participantConvIds.filter((cid) => !groupMap.has(cid));
          if (unresolvedIds.length > 0) {
            try {
              const { data: fallbackChats } = await client
                .from('chats')
                .select('*')
                .in('id', unresolvedIds);
              (fallbackChats || []).forEach((g: any) => {
                if (g?.id) {
                  const matchingPart = (myConvParts || []).find(
                    (p: any) => String(p.conversation_id) === String(g.id)
                  );
                  groupMap.set(String(g.id), {
                    ...g,
                    joined_at: matchingPart?.joined_at || g.created_at,
                  });
                }
              });
            } catch {}
          }

          // CRITICAL GUARANTEE: Every conversation_id in conversation_participants for currentUser.id
          // MUST be added to groupMap even if conversations row or localStorage cache is not yet available
          const cachedGroups = loadSavedGroupChats(currentUser.id);
          (myConvParts || []).forEach((part: any) => {
            const cid = String(part.conversation_id || '');
            if (cid && !removedGroupIdsRef.current.has(cid) && !groupMap.has(cid)) {
              const cached = cachedGroups.find((cg) => String(cg.id) === cid);
              groupMap.set(cid, {
                id: cid,
                type: 'group',
                name: cached?.group_name || 'مجموعة',
                group_name: cached?.group_name || 'مجموعة',
                created_by: cached?.created_by || String(currentUser.id),
                created_at: cached?.created_at || part.joined_at || new Date().toISOString(),
                joined_at: part.joined_at || cached?.joined_at || cached?.created_at || new Date().toISOString(),
                participants: cached?.participants || [String(currentUser.id)],
                is_frozen: Boolean(cached?.is_frozen),
              });
            }
          });
        }

        // Also include any group conversations created by currentUser.id directly
        try {
          const { data: createdConvs } = await client
            .from('conversations')
            .select('*')
            .eq('type', 'group')
            .or(`created_by.eq.${currentUser.id},user_id.eq.${currentUser.id}`);

          (createdConvs || []).forEach((c: any) => {
            const cid = String(c?.id || '');
            if (cid && !removedGroupIdsRef.current.has(cid) && !groupMap.has(cid)) {
              groupMap.set(cid, {
                ...c,
                joined_at: c.created_at,
              });
            }
          });
        } catch {}

        // Fallback to legacy 'chats' / 'chat_participants' if present (strictly scoped to UUID currentUser.id)
        if (isValidUuid(currentUser.id)) {
          try {
            const { data: myPartRows } = await client
              .from('chat_participants')
              .select('chat_id')
              .eq('user_id', currentUser.id);

            const myGroupChatIds = Array.from(
              new Set(
                (myPartRows || [])
                  .map((r: any) => String(r.chat_id || ''))
                  .filter((cid) => Boolean(cid) && !removedGroupIdsRef.current.has(cid))
              )
            );

            if (myGroupChatIds.length > 0) {
              const { data: assignedChatRows } = await client
                .from('chats')
                .select('*')
                .in('id', myGroupChatIds);

              (assignedChatRows || []).forEach((g: any) => {
                if (g?.id && !groupMap.has(String(g.id))) {
                  groupMap.set(String(g.id), g);
                }
              });
            }
          } catch {}
        }

        const myChats = Array.from(groupMap.values());

        // 2. Fetch the latest message and participants for each group so empty groups (lastMessage === null) are NEVER hidden
        const chatsWithDetails = await Promise.all(
          myChats.map(async (chat) => {
            let latestMessage: any = null;

            // Check if LEFT JOIN on messages already returned messages
            if (Array.isArray(chat.messages) && chat.messages.length > 0) {
              const sortedJoinedMsgs = [...chat.messages].sort(
                (m1: any, m2: any) => getSafeTimestamp(m2?.created_at) - getSafeTimestamp(m1?.created_at)
              );
              latestMessage = sortedJoinedMsgs[0];
            }

            if (!latestMessage) {
              try {
                let { data: evaMsgData, error: evaMsgErr } = await client
                  .from('eva_messages')
                  .select('*')
                  .or(`conversation_id.eq.${chat.id},receiver_id.eq.${chat.id}`)
                  .order('created_at', { ascending: false })
                  .limit(1);

                if (evaMsgErr) {
                  const fb = await client
                    .from('eva_messages')
                    .select('*')
                    .eq('receiver_id', chat.id)
                    .order('created_at', { ascending: false })
                    .limit(1);
                  evaMsgData = fb.data;
                }

                if (evaMsgData && evaMsgData.length > 0) {
                  latestMessage = {
                    content: evaMsgData[0].content || evaMsgData[0].text || '',
                    created_at: evaMsgData[0].created_at,
                    sender_id: evaMsgData[0].sender_id,
                  };
                } else {
                  const { data: msgData, error: msgErr } = await client
                    .from('messages')
                    .select('content, created_at, sender_id')
                    .eq('receiver_id', chat.id)
                    .order('created_at', { ascending: false })
                    .limit(1);

                  if (!msgErr && msgData && msgData.length > 0) {
                    latestMessage = msgData[0];
                  }
                }
              } catch {}
            }

            let participants: any[] = [];
            try {
              const { data: cpRows, error: cpErr } = await client
                .from('conversation_participants')
                .select('*')
                .eq('conversation_id', chat.id);

              if (!cpErr && cpRows && cpRows.length > 0) {
                participants = cpRows;
              } else if (isValidUuid(chat.id)) {
                const { data: plainParts } = await client
                  .from('chat_participants')
                  .select('*')
                  .eq('chat_id', chat.id);
                participants = plainParts || [];
              }
            } catch {}

            return {
              ...chat,
              latestMessage: latestMessage || null,
              otherParticipants: participants || [],
            };
          })
        );

        // Abort if component unmounted or if a newer fetchChats call was started while this one was in flight
        if (!isMounted || currentRequestId < fetchRequestIdRef.current) {
          return;
        }

        // 3. Safe sorting for chatsWithDetails: latestMessage.created_at -> joined_at -> created_at
        chatsWithDetails.sort((a, b) => {
          const timeA = getSafeTimestamp(a.latestMessage?.created_at || a.joined_at || a.created_at);
          const timeB = getSafeTimestamp(b.latestMessage?.created_at || b.joined_at || b.created_at);
          return timeB - timeA;
        });

        // Build strictly the current user's group records
        const fetchedUserGroups: GroupChatRecord[] = chatsWithDetails.map((g) => {
          const partIds = (g.otherParticipants || [])
            .map((p: any) => String(p.user_id || p.id || ''))
            .filter(Boolean);
          const adminIds = (g.otherParticipants || [])
            .filter((p: any) => p.role === 'admin' || p.is_admin === true)
            .map((p: any) => String(p.user_id || p.id || ''))
            .filter(Boolean);

          const effectiveTimestamp =
            g.latestMessage?.created_at || g.joined_at || g.created_at || new Date().toISOString();

          return {
            id: String(g.id),
            type: 'group',
            group_name: g.name || g.group_name || 'مجموعة',
            avatar_url: stripBase64Url(g.avatar_url || g.avatar || '') || undefined,
            created_by: String(g.created_by || g.user_id || currentUser.id),
            created_at: effectiveTimestamp,
            joined_at: g.joined_at || g.created_at || effectiveTimestamp,
            participants: Array.from(
              new Set([
                String(currentUser.id),
                ...(Array.isArray(g.participants) ? g.participants.map(String) : []),
                ...partIds,
              ])
            ),
            admin_ids:
              adminIds.length > 0 ? adminIds : [String(g.created_by || g.user_id || currentUser.id)],
            is_frozen: Boolean(g.is_frozen),
            last_message: g.latestMessage
              ? {
                  id: g.latestMessage.id ? String(g.latestMessage.id) : undefined,
                  text: String(g.latestMessage.content || g.latestMessage.text || ''),
                  created_at: String(g.latestMessage.created_at || effectiveTimestamp),
                  sender_id: String(g.latestMessage.sender_id || ''),
                  message_type: g.latestMessage.message_type,
                  media_url: g.latestMessage.media_url,
                }
              : null,
          };
        });

        // Use functional state update to merge with prev so Realtime-injected groups are NEVER overwritten or lost
        setGroupChats((prev) => {
          const mergedMap = new Map<string, GroupChatRecord>();

          // 1. Keep all valid existing groups in prev (including groups just injected via Realtime)
          prev.forEach((existingGroup) => {
            const gid = String(existingGroup?.id || '');
            if (gid && !removedGroupIdsRef.current.has(gid)) {
              mergedMap.set(gid, {
                ...existingGroup,
                participants: Array.from(
                  new Set([
                    String(currentUser.id),
                    ...(Array.isArray(existingGroup.participants)
                      ? existingGroup.participants.map(String)
                      : []),
                  ])
                ),
              });
            }
          });

          // 2. Merge fetched groups while preserving richer group_name or newer joined_at from prev if DB returned a fallback
          fetchedUserGroups.forEach((fetchedGroup) => {
            const gid = String(fetchedGroup?.id || '');
            if (!gid || removedGroupIdsRef.current.has(gid)) return;

            const prevGroup = mergedMap.get(gid);
            if (prevGroup) {
              const isGenericFetchedName =
                !fetchedGroup.group_name ||
                fetchedGroup.group_name === 'مجموعة' ||
                fetchedGroup.group_name === 'مجموعة جديدة';
              const resolvedName =
                isGenericFetchedName && prevGroup.group_name
                  ? prevGroup.group_name
                  : fetchedGroup.group_name;

              const prevTime = getSafeTimestamp(prevGroup.joined_at || prevGroup.created_at);
              const fetchedTime = getSafeTimestamp(fetchedGroup.joined_at || fetchedGroup.created_at);
              const newestIso =
                prevTime > fetchedTime
                  ? prevGroup.joined_at || prevGroup.created_at
                  : fetchedGroup.joined_at || fetchedGroup.created_at;

              mergedMap.set(gid, {
                ...prevGroup,
                ...fetchedGroup,
                group_name: resolvedName,
                created_at: newestIso,
                joined_at: newestIso,
                participants: Array.from(
                  new Set([
                    String(currentUser.id),
                    ...(prevGroup.participants || []).map(String),
                    ...(fetchedGroup.participants || []).map(String),
                  ])
                ),
              });
            } else {
              mergedMap.set(gid, fetchedGroup);
            }
          });

          const mergedList = Array.from(mergedMap.values()).sort(
            (a, b) =>
              getSafeTimestamp(b.joined_at || b.created_at) -
              getSafeTimestamp(a.joined_at || a.created_at)
          );
          replaceSavedGroupChats(mergedList, currentUser.id);
          return mergedList;
        });

        // Step 4: Lightweight paginated inbox previews (ONLY real active conversations involving currentUser.id)
        const inboxPreviews = await fetchLightweightInboxPreviews({
          client,
          userId: String(currentUser.id),
          limit: INBOX_CONVERSATION_LIMIT,
          excludePartnerIds: new Set(groupMap.keys()),
        });

        if (!isMounted || currentRequestId < fetchRequestIdRef.current) {
          return;
        }

        const profileMap = new Map<string, EvaUser>();
        inboxPreviews.forEach((preview) => {
          profileMap.set(String(preview.partnerId), preview.user);
        });

        const previewByPartnerId = new Map<string, EvaChatMessage>();
        inboxPreviews.forEach((p) => previewByPartnerId.set(String(p.partnerId), p.lastMessage));

        const finalProfiles = Array.from(profileMap.values());
        const conversationList = finalProfiles
          .map((profile) => {
            const lastMsg = previewByPartnerId.get(String(profile.id)) || null;
            if (!lastMsg) return null;
            return {
              id: profile.id,
              username: profile.username || 'عضو EVA',
              full_name: profile.username || '',
              avatar_url: stripBase64Url(profile.avatar || ''),
              last_message: formatChatPreview(lastMsg) || '',
              last_message_time: lastMsg.createdAt,
              has_unread: !lastMsg.isRead && String(lastMsg.receiverId) === String(currentUser.id),
            };
          })
          .filter((item): item is NonNullable<typeof item> => Boolean(item))
          .sort(
            (a, b) => getSafeTimestamp(b.last_message_time) - getSafeTimestamp(a.last_message_time)
          )
          .slice(0, INBOX_CONVERSATION_LIMIT);

        if (isMounted && currentRequestId === fetchRequestIdRef.current) {
          setConversations((prev) => {
            const combined = [...chatsWithDetails, ...conversationList];
            const seenIds = new Set(combined.map((c) => String(c.id)));
            const preservedRealtime = prev.filter(
              (c) =>
                c?.id &&
                !seenIds.has(String(c.id)) &&
                !removedGroupIdsRef.current.has(String(c.id))
            );
            const nextList = [...preservedRealtime, ...combined].slice(
              0,
              INBOX_CONVERSATION_LIMIT + chatsWithDetails.length
            );
            try {
              sessionStorage.setItem('eva_session_owner_id', String(currentUser.id));
              if (nextList.length > 0) {
                sessionStorage.setItem(
                  'eva_session_conversations',
                  JSON.stringify(nextList.slice(0, INBOX_CONVERSATION_LIMIT))
                );
                localStorage.setItem(
                  'eva_cached_conversations',
                  JSON.stringify(nextList.slice(0, INBOX_CONVERSATION_LIMIT))
                );
              } else {
                sessionStorage.removeItem('eva_session_conversations');
                localStorage.removeItem('eva_cached_conversations');
              }
            } catch {}
            return nextList;
          });

          if (finalProfiles.length > 0) {
            setUsers((prev) => {
              const updatedMap = new Map<string, EvaUser>();
              prev.forEach((u) => updatedMap.set(String(u.id), u));
              finalProfiles.forEach((u) => {
                const existing = updatedMap.get(String(u.id));
                updatedMap.set(String(u.id), existing ? { ...existing, ...u } : u);
              });
              return Array.from(updatedMap.values());
            });
          }

          // Store ONLY the single latest preview message per active conversation (including groups!)
          const groupPreviewMessages: EvaChatMessage[] = chatsWithDetails
            .filter((g) => g?.id && g?.latestMessage)
            .map((g) =>
              normalizeMessage({
                id: g.latestMessage.id || `grp_prev_${g.id}`,
                sender_id: g.latestMessage.sender_id || '',
                receiver_id: String(g.id),
                conversation_id: String(g.id),
                content: g.latestMessage.content || g.latestMessage.text || '',
                text: g.latestMessage.content || g.latestMessage.text || '',
                created_at: g.latestMessage.created_at || g.joined_at || g.created_at,
                message_type: g.latestMessage.message_type,
                media_url: g.latestMessage.media_url,
                is_read: true,
              })
            )
            .filter((m) => !isNotificationPayload(m.text));

          // Merge latest preview messages AND all unread incoming messages per conversation
          // so per-chat unread counters and BottomNav badge stay 100% accurate.
          const mergedMsgMap = new Map<string, EvaChatMessage>();
          const pushMsg = (m: EvaChatMessage | null | undefined) => {
            if (!m?.id) return;
            const idStr = String(m.id);
            const existing = mergedMsgMap.get(idStr);
            mergedMsgMap.set(
              idStr,
              existing ? { ...existing, ...m, isRead: Boolean(existing.isRead || m.isRead) } : m
            );
          };

          inboxPreviews.forEach((p) => {
            pushMsg(p.lastMessage);
            (p.unreadMessages || []).forEach(pushMsg);
          });
          groupPreviewMessages.forEach(pushMsg);

          const hydratedPreviewMessages = Array.from(mergedMsgMap.values()).sort(
            (a, b) => getSafeTimestamp(a.createdAt) - getSafeTimestamp(b.createdAt)
          );

          setChatMessages(hydratedPreviewMessages);
          try {
            if (hydratedPreviewMessages.length > 0) {
              localStorage.setItem(
                'eva_chat_cache',
                JSON.stringify(hydratedPreviewMessages.slice(-200))
              );
            } else {
              localStorage.removeItem('eva_chat_cache');
            }
          } catch {}
        }
      } catch (err) {
        console.error('Critical error fetching chats:', err);
      } finally {
        if (isMounted) {
          setIsInitialLoading(false);
        }
      }
    };

    // 1. Initial fetch of chats & group assignments
    void fetchChats();

    // Helper to immediately inject and enrich a newly assigned conversation in UI state without waiting
    const handleNewParticipantAssignment = async (payload: any) => {
      const newRow = payload?.new as any;
      const newConvId = String(newRow?.conversation_id || '');
      if (!newConvId || !isMounted) {
        setTimeout(() => {
          if (isMounted) void fetchChats();
        }, 300);
        return;
      }

      removedGroupIdsRef.current.delete(newConvId);
      setDeletedUserIds((prev) => {
        if (!prev.has(newConvId)) return prev;
        const next = new Set(prev);
        next.delete(newConvId);
        try {
          localStorage.setItem(`eva_deleted_chats_${currentUser.id}`, JSON.stringify(Array.from(next)));
        } catch {}
        return next;
      });
      const joinedIso = newRow?.joined_at || new Date().toISOString();

      // Step A: Immediately inject optimistic group record so UI updates in 0ms and never waits on queries
      setGroupChats((prev) => {
        const existing = prev.find((g) => String(g.id) === newConvId);
        const optimisticRecord: GroupChatRecord = {
          id: newConvId,
          type: 'group',
          group_name: existing?.group_name || 'مجموعة جديدة',
          created_by: existing?.created_by || String(currentUser.id),
          created_at: joinedIso,
          joined_at: joinedIso,
          participants: Array.from(
            new Set([String(currentUser.id), ...(existing?.participants || []).map(String)])
          ),
          admin_ids: existing?.admin_ids || [String(currentUser.id)],
          is_frozen: Boolean(existing?.is_frozen),
        };
        const filtered = prev.filter((g) => String(g.id) !== newConvId);
        const updated = [optimisticRecord, ...filtered];
        replaceSavedGroupChats(updated, currentUser.id);
        return updated;
      });

      // Step B: Fetch conversation metadata & participants to enrich the group record in place
      try {
        let { data: newConv } = await client
          .from('conversations')
          .select('*')
          .eq('id', newConvId)
          .maybeSingle();

        if (!newConv) {
          const fbChat = await client
            .from('chats')
            .select('*')
            .eq('id', newConvId)
            .maybeSingle();
          newConv = fbChat.data;
        }

        const { data: partRows } = await client
          .from('conversation_participants')
          .select('*')
          .eq('conversation_id', newConvId);

        const partIds = Array.from(
          new Set([
            String(currentUser.id),
            ...(partRows || []).map((p: any) => String(p.user_id || '')).filter(Boolean),
          ])
        );
        const adminIds = (partRows || [])
          .filter((p: any) => p.role === 'admin' || p.is_admin === true)
          .map((p: any) => String(p.user_id || ''))
          .filter(Boolean);

        if (isMounted) {
          setGroupChats((prev) => {
            const existing = prev.find((g) => String(g.id) === newConvId);
            const enrichedRecord: GroupChatRecord = {
              id: newConvId,
              type: 'group',
              group_name:
                newConv?.name ||
                newConv?.group_name ||
                (existing?.group_name && existing.group_name !== 'مجموعة جديدة'
                  ? existing.group_name
                  : 'مجموعة جديدة'),
              avatar_url:
                stripBase64Url(newConv?.avatar_url || newConv?.avatar || existing?.avatar_url || '') ||
                undefined,
              created_by: String(
                newConv?.created_by || newConv?.user_id || existing?.created_by || currentUser.id
              ),
              created_at: joinedIso,
              joined_at: joinedIso,
              participants: Array.from(
                new Set([...partIds, ...(existing?.participants || []).map(String)])
              ),
              admin_ids:
                adminIds.length > 0
                  ? adminIds
                  : existing?.admin_ids || [
                      String(newConv?.created_by || newConv?.user_id || currentUser.id),
                    ],
              is_frozen: Boolean(newConv?.is_frozen ?? existing?.is_frozen),
            };
            const filtered = prev.filter((g) => String(g.id) !== newConvId);
            const updated = [enrichedRecord, ...filtered];
            replaceSavedGroupChats(updated, currentUser.id);
            return updated;
          });

          setConversations((prev) => [
            {
              ...(newConv || {}),
              id: newConvId,
              type: 'group',
              joined_at: joinedIso,
              latestMessage: null,
              otherParticipants: partRows || [],
            },
            ...prev.filter((c) => String(c.id) !== newConvId),
          ]);
        }
      } catch (err) {
        console.warn('Immediate group fetch note:', err);
      }

      // Step C: Trigger full fetchChats after 300ms to sync any remaining profiles
      setTimeout(() => {
        if (isMounted) void fetchChats();
      }, 300);
    };

    // Realtime subscription for messages, eva_messages, and conversation_participants
    let channel: any = null;
    let participantsSubscription: any = null;
    let removalsSubscription: any = null;

    if (client && currentUser?.id) {
      // 2. Real-time Subscription for new group assignments on conversation_participants (strictly user-scoped)
      participantsSubscription = client
        .channel(`public:conversation_participants:${currentUser.id}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'conversation_participants',
            filter: `user_id=eq.${currentUser.id}`,
          },
          (payload) => {
            const addedUserId = String((payload?.new as any)?.user_id || '');
            if (!addedUserId || addedUserId === String(currentUser.id)) {
              void handleNewParticipantAssignment(payload);
            }
          }
        )
        .on('broadcast', { event: 'group_member_added' }, (payload) => {
          const targetIds: string[] = Array.isArray(payload?.payload?.user_ids)
            ? payload.payload.user_ids.map(String)
            : [];
          const incomingChat = payload?.payload?.chat;
          if (incomingChat?.id && targetIds.includes(String(currentUser.id))) {
            const newConvId = String(incomingChat.id);
            removedGroupIdsRef.current.delete(newConvId);
            setDeletedUserIds((prev) => {
              if (!prev.has(newConvId)) return prev;
              const next = new Set(prev);
              next.delete(newConvId);
              try {
                localStorage.setItem(`eva_deleted_chats_${currentUser.id}`, JSON.stringify(Array.from(next)));
              } catch {}
              return next;
            });
            const nowIso = incomingChat.created_at || new Date().toISOString();
            const record: GroupChatRecord = {
              id: newConvId,
              type: 'group',
              group_name: incomingChat.name || incomingChat.group_name || 'مجموعة',
              avatar_url: stripBase64Url(incomingChat.avatar_url || incomingChat.avatar || '') || undefined,
              created_by: String(incomingChat.created_by || currentUser.id),
              created_at: nowIso,
              joined_at: nowIso,
              participants: Array.from(
                new Set([
                  String(currentUser.id),
                  ...(Array.isArray(incomingChat.participants)
                    ? incomingChat.participants.map(String)
                    : []),
                ])
              ),
              is_frozen: Boolean(incomingChat.is_frozen),
            };
            if (isMounted) {
              setGroupChats((prev) => {
                const filtered = prev.filter((g) => String(g.id) !== newConvId);
                const updated = [record, ...filtered];
                replaceSavedGroupChats(updated, currentUser.id);
                return updated;
              });
              setConversations((prev) => [
                { ...incomingChat, id: newConvId, joined_at: nowIso, latestMessage: null },
                ...prev.filter((c) => String(c.id) !== newConvId),
              ]);
            }
          }
          setTimeout(() => {
            if (isMounted) void fetchChats();
          }, 300);
        })
        .subscribe();

      // 3. Listen for group removals / leaving on conversation_participants
      removalsSubscription = client
        .channel(`public:conversation_participants_deletions:${currentUser.id}`)
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'conversation_participants',
            filter: `user_id=eq.${currentUser.id}`,
          },
          (payload) => {
            const removedConvId = String((payload.old as any)?.conversation_id || '');
            if (removedConvId) {
              removedGroupIdsRef.current.add(removedConvId);
              setGroupChats((prev) => {
                const updated = prev.filter((g) => String(g.id) !== removedConvId);
                replaceSavedGroupChats(updated, currentUser.id);
                return updated;
              });
              setConversations((prev) => prev.filter((c) => String(c.id) !== removedConvId));
            }
            setTimeout(() => {
              if (isMounted) void fetchChats();
            }, 300);
          }
        )
        .subscribe();

      const handleIncomingRealtimeMsg = async (payload: any) => {
        if (!isMounted || !payload?.new) return;
        const newMsg = normalizeMessage(payload.new);
        if (isNotificationPayload(newMsg.text)) return;
        const myIdStr = String(currentUser.id);
        const savedGroupIds = new Set(loadSavedGroupChats(currentUser.id).map((g) => String(g.id)));
        const isGroupMsg =
          savedGroupIds.has(String(newMsg.receiverId)) ||
          savedGroupIds.has(String(newMsg.conversationId));

        if (
          !isGroupMsg &&
          String(newMsg.senderId) !== myIdStr &&
          String(newMsg.receiverId) !== myIdStr
        ) {
          return;
        }

        const otherUserId = isGroupMsg
          ? String(newMsg.receiverId || newMsg.conversationId)
          : String(newMsg.senderId) === myIdStr
          ? String(newMsg.receiverId)
          : String(newMsg.senderId);

        const incomingSenderId = String(newMsg.senderId || '').trim();
        if (incomingSenderId && incomingSenderId !== myIdStr) {
          const typingConvId = buildTypingConversationId(myIdStr, otherUserId, isGroupMsg);
          if (typingConvId) {
            clearUserTyping(typingConvId, incomingSenderId);
          }
        }

        // Preserve all unread incoming messages for accurate per-chat unread pill counts,
        // while collapsing older already-read previews for the same partner.
        setChatMessages((prev) => {
          if (prev.some((m) => String(m.id) === String(newMsg.id))) return prev;
          const preservedForInbox = prev.filter((m) => {
            const belongsToPartner = isGroupMsg
              ? String(m.receiverId) === otherUserId || String(m.conversationId) === otherUserId
              : (String(m.senderId) === myIdStr ? String(m.receiverId) : String(m.senderId)) ===
                otherUserId;
            if (!belongsToPartner) return true;
            // Keep all unread incoming messages so the unread counter increments accurately (1 -> 2 -> 3...)
            const isUnreadIncoming = !m.isRead && String(m.senderId) !== myIdStr;
            return isUnreadIncoming;
          });
          const updated = [...preservedForInbox, newMsg]
            .sort((a, b) => getSafeTimestamp(a.createdAt) - getSafeTimestamp(b.createdAt))
            .slice(-200);
          try {
            localStorage.setItem('eva_chat_cache', JSON.stringify(updated));
          } catch {}
          return updated;
        });

        // Lightweight partner profile lookup if not yet in state
        if (otherUserId && otherUserId !== myIdStr && !savedGroupIds.has(otherUserId)) {
          try {
            const [{ data: userRow }, { data: profileRow }] = await Promise.all([
              client
                .from('eva_users')
                .select('id, username, handle, avatar, avatar_url, level, email, bio, created_at')
                .eq('id', otherUserId)
                .maybeSingle(),
              client
                .from('profiles')
                .select('id, username, avatar_url')
                .eq('id', otherUserId)
                .maybeSingle(),
            ]);
            const mergedRow =
              userRow || profileRow ? { ...(profileRow || {}), ...(userRow || {}), id: otherUserId } : null;
            if (mergedRow && isMounted) {
              const normPartner = normalizeUser({
                ...mergedRow,
                avatar: stripBase64Url(mergedRow.avatar || mergedRow.avatar_url || '') || undefined,
              });
              setUsers((prev) => {
                if (prev.some((u) => String(u.id) === String(normPartner.id))) {
                  return prev.map((u) =>
                    String(u.id) === String(normPartner.id) ? { ...u, ...normPartner } : u
                  );
                }
                return [normPartner, ...prev];
              });
            }
          } catch {}
        }
      };

      const handleRealtimeMsgUpdated = (payload: any) => {
        if (!isMounted || !payload?.new) return;
        const updatedMsg = normalizeMessage(payload.new);
        if (isNotificationPayload(updatedMsg.text)) return;
        const myIdStr = String(currentUser.id);
        const savedGroupIds = new Set(loadSavedGroupChats(currentUser.id).map((g) => String(g.id)));
        const isMine =
          String(updatedMsg.senderId) === myIdStr ||
          String(updatedMsg.receiverId) === myIdStr ||
          savedGroupIds.has(String(updatedMsg.receiverId)) ||
          savedGroupIds.has(String(updatedMsg.conversationId));
        if (!isMine) return;

        setChatMessages((prev) => {
          const next = prev.map((m) =>
            String(m.id) === String(updatedMsg.id) ? { ...m, ...updatedMsg } : m
          );
          try {
            localStorage.setItem('eva_chat_cache', JSON.stringify(next.slice(-200)));
          } catch {}
          return next;
        });
      };

      const handleRealtimeMsgDeleted = (payload: any) => {
        if (!isMounted) return;
        const isLocalDispatch = Boolean(payload?.detail);
        const deletedId = String(payload?.old?.id || payload?.detail?.messageId || payload?.detail?.id || '');
        if (!deletedId) {
          void fetchChats();
          return;
        }
        const existed = chatMessagesRef.current.some((m) => String(m.id) === deletedId);
        if (!existed && !isLocalDispatch) return;

        setChatMessages((prev) => {
          const next = prev.filter((m) => String(m.id) !== deletedId);
          try {
            if (next.length > 0) {
              localStorage.setItem('eva_chat_cache', JSON.stringify(next.slice(-200)));
            } else {
              localStorage.removeItem('eva_chat_cache');
            }
          } catch {}
          return next;
        });
        void fetchChats();
      };

      window.addEventListener('eva_message_deleted', handleRealtimeMsgDeleted as EventListener);

      // Single lightweight scoped Realtime channel (filtered strictly by currentUser.id — zero global firehose)
      channel = client
        .channel(`inbox_preview_${currentUser.id}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'eva_messages',
            filter: `receiver_id=eq.${currentUser.id}`,
          },
          handleIncomingRealtimeMsg
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'eva_messages',
            filter: `sender_id=eq.${currentUser.id}`,
          },
          handleIncomingRealtimeMsg
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'eva_messages',
            filter: `receiver_id=eq.${currentUser.id}`,
          },
          handleRealtimeMsgUpdated
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `receiver_id=eq.${currentUser.id}`,
          },
          handleIncomingRealtimeMsg
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `sender_id=eq.${currentUser.id}`,
          },
          handleIncomingRealtimeMsg
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'messages',
            filter: `receiver_id=eq.${currentUser.id}`,
          },
          handleRealtimeMsgUpdated
        )
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'eva_messages',
          },
          handleRealtimeMsgDeleted
        )
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'messages',
          },
          handleRealtimeMsgDeleted
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'eva_notifications',
            filter: `recipient_id=eq.${currentUser.id}`,
          },
          () => {
            void fetchChats();
          }
        )
        .on('broadcast', { event: 'shout' }, (payload) => {
          const raw = payload?.payload;
          if (!raw) return;
          const targetId = String(raw.receiver_id || raw.conversation_id || '');
          const savedGroupIds = new Set(loadSavedGroupChats(currentUser.id).map((g) => String(g.id)));
          if (targetId && savedGroupIds.has(targetId)) {
            void handleIncomingRealtimeMsg({ new: raw });
          }
        })
        .subscribe();

      return () => {
        isMounted = false;
        window.removeEventListener('eva_message_deleted', handleRealtimeMsgDeleted as EventListener);
        if (client) {
          if (channel) void client.removeChannel(channel);
          if (participantsSubscription) void client.removeChannel(participantsSubscription);
          if (removalsSubscription) void client.removeChannel(removalsSubscription);
        }
      };
    }

    return () => {
      isMounted = false;
      if (client) {
        if (channel) void client.removeChannel(channel);
        if (participantsSubscription) void client.removeChannel(participantsSubscription);
        if (removalsSubscription) void client.removeChannel(removalsSubscription);
      }
    };
  }, [currentUser?.id, isOfficialEvaAccount, supabaseConfig, setUsers, setChatMessages]);

  const handleTouchStartChat = (u: EvaUser) => {
    longPressTriggeredRef.current = false;
    chatLongPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      if (navigator.vibrate) {
        try {
          navigator.vibrate(40);
        } catch {}
      }
      setSelectedChatUser(u);
      setActiveContextMenuId(u.id);
    }, 500);
  };

  const handleTouchEndChat = () => {
    if (chatLongPressTimerRef.current) {
      clearTimeout(chatLongPressTimerRef.current);
      chatLongPressTimerRef.current = null;
    }
  };

  const handleContextMenuChat = (e: React.MouseEvent, u: EvaUser) => {
    e.preventDefault();
    setSelectedChatUser(u);
    setActiveContextMenuId(u.id);
  };

  const isImageMessage = (txt: string) => {
    if (!txt) return false;
    return (
      txt.startsWith('data:image/') ||
      txt.startsWith('blob:') ||
      txt.includes('supabase.co/storage/v1/object/public/chat_images') ||
      txt.includes('/storage/v1/object/public/chat_images') ||
      txt.includes('cloudinary.com') ||
      /\.(jpeg|jpg|gif|png|webp)($|\?)/i.test(txt)
    );
  };

  const formatInstaTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return '';
      const now = new Date();
      const diffMs = now.getTime() - d.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      const diffHours = Math.floor(diffMins / 60);
      const diffDays = Math.floor(diffHours / 24);

      if (diffMins < 1) return 'الآن';
      if (diffMins < 60) return `${diffMins} د`;
      if (diffHours < 24) return `${diffHours} س`;
      if (diffDays < 7) return `${diffDays} ي`;
      return d.toLocaleDateString('ar-SA', { month: 'numeric', day: 'numeric' });
    } catch {
      return '';
    }
  };

  const formatSeenDay = (dateStr?: string) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return '';
      const now = new Date();
      const isToday = d.toDateString() === now.toDateString();
      if (isToday) {
        return d.toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' });
      }
      return d.toLocaleDateString('ar-SA', { weekday: 'short' });
    } catch {
      return '';
    }
  };

  const otherUsers = useMemo(() => {
    const seen = new Set<string>();
    const list: EvaUser[] = [];
    const myIdStr = String(currentUser?.id || '');
    for (const u of [...users, ...remoteSearchedUsers]) {
      if (!u?.id || String(u.id) === myIdStr) continue;
      const key = String(u.id);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(u);
    }
    return list;
  }, [users, remoteSearchedUsers, currentUser?.id]);

  // Build strict user-scoped conversation list:
  // - Empty inbox by default for new accounts (zero member directory leakage)
  // - Shows ONLY threads where currentUser.id is an active participant with real messages OR explicit group membership
  // - Allows intentional member discovery ONLY when searchQuery is actively non-empty
  const filteredConversations = useMemo(() => {
    const myIdStr = String(currentUser?.id || '').trim();
    if (!myIdStr) return [];

    const trimmedSearch = sanitizeSearchQuery(searchQuery).trim();
    const isSearching = trimmedSearch.length > 0;
    const cleanQ = trimmedSearch.toLowerCase();

    const userGroupList = groupChats.filter(
      (g) =>
        g &&
        g.id &&
        (String(g.created_by || '') === myIdStr ||
          (Array.isArray(g.participants) && g.participants.map(String).includes(myIdStr)))
    );
    const groupEntities = userGroupList.map((g) => groupRecordToChatEntity(g));
    const groupIdSet = new Set(userGroupList.map((g) => String(g.id)));

    const targetMap = new Map<string, EvaUser>();
    for (const target of groupEntities) {
      if (!target?.id) continue;
      const key = String(target.id);
      if (!targetMap.has(key)) {
        targetMap.set(key, target);
      }
    }

    // Add DM partners who actually have messages involving currentUser.id
    const activePartnerIds = new Set<string>();
    for (const m of chatMessages) {
      if (!m || isNotificationPayload(m.text)) continue;
      const sId = String(m.senderId || (m as any).sender_id || '').trim();
      const rId = String(m.receiverId || (m as any).receiver_id || '').trim();
      const cId = String(m.conversationId || (m as any).conversation_id || '').trim();
      if (groupIdSet.has(rId) || groupIdSet.has(cId)) continue;
      if (sId === myIdStr && rId && rId !== myIdStr) {
        activePartnerIds.add(rId);
      } else if (rId === myIdStr && sId && sId !== myIdStr) {
        activePartnerIds.add(sId);
      }
    }

    for (const u of otherUsers) {
      if (!u?.id) continue;
      const key = String(u.id);
      if (groupIdSet.has(key)) continue;
      if (isSearching || activePartnerIds.has(key)) {
        if (!targetMap.has(key)) {
          targetMap.set(key, u);
        }
      }
    }

    // Ensure every active DM partner has a target entry even if their profile hasn't synced to `users` yet
    for (const pid of activePartnerIds) {
      if (!targetMap.has(pid) && !groupIdSet.has(pid)) {
        const fromConv = conversations.find((c) => String(c?.id) === pid);
        if (fromConv) {
          targetMap.set(
            pid,
            normalizeUser({
              id: pid,
              username: fromConv.username || fromConv.full_name || 'مستخدم EVA',
              avatar: fromConv.avatar_url || undefined,
            })
          );
        }
      }
    }

    const allChatTargets: EvaUser[] = Array.from(targetMap.values());

    return allChatTargets
      .filter((u) => u && u.id && !deletedUserIds.has(u.id))
      .map((u) => {
        const uIdStr = String(u.id);
        const isGroupTarget = Boolean((u as any).isGroup || (u as any).type === 'group') && groupIdSet.has(uIdStr);
        const validUserMsgs = chatMessages
          .filter((m) => m && !isNotificationPayload(m.text))
          .filter((m) => {
            if (isGroupTarget) {
              return (
                String(m.receiverId) === uIdStr ||
                String(m.conversationId) === uIdStr
              );
            }
            return (
              (String(m.senderId) === myIdStr && String(m.receiverId) === uIdStr) ||
              (String(m.senderId) === uIdStr && String(m.receiverId) === myIdStr)
            );
          })
          .sort((a, b) => getSafeTimestamp(a.createdAt) - getSafeTimestamp(b.createdAt));

        const lastMsg = validUserMsgs.length > 0 ? validUserMsgs[validUserMsgs.length - 1] : null;
        const unreadCount = validUserMsgs.filter((m) => {
          const sid = String(m.senderId || (m as any).sender_id || '').trim();
          return Boolean(sid) && sid !== myIdStr && !m.isRead;
        }).length;

        return {
          user: u,
          lastMsg,
          unreadCount,
          isGroupTarget,
          isPinned: isChatPinned(u.id),
        };
      })
      .filter(({ user, lastMsg, isGroupTarget }) => {
        // Strict empty-inbox guarantee: when NOT searching, NEVER show any DM user without a real message
        if (!isSearching) {
          if (!isGroupTarget && !lastMsg) {
            return false;
          }
          return true;
        }

        // Owner Inbox (run.egg@gmail.com) even during search prioritizes real conversations unless matching query
        if (isOfficialEvaAccount && !isGroupTarget && !lastMsg && !isSearching) {
          return false;
        }

        const matchesUser =
          scoreUserSearchMatch(user, searchQuery) > 0 ||
          Boolean((user as any).group_name && String((user as any).group_name).toLowerCase().includes(cleanQ));
        const matchesLastMsg = Boolean(
          lastMsg?.text && String(lastMsg.text).toLowerCase().includes(cleanQ)
        );
        return matchesUser || matchesLastMsg;
      })
      .sort((a, b) => {
        // Pinned conversations always on top
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;

        // When searching, rank existing conversations above cold directory results
        if (isSearching) {
          const aHasActivity = Boolean(a.lastMsg || a.isGroupTarget);
          const bHasActivity = Boolean(b.lastMsg || b.isGroupTarget);
          if (aHasActivity && !bHasActivity) return -1;
          if (!aHasActivity && bHasActivity) return 1;
        }

        // Safely fallback to joined_at or created_at when lastMsg is null (empty groups)
        const dateA =
          a.lastMsg?.createdAt ||
          (a.user as any).joined_at ||
          (a.user as any).created_at ||
          a.user.createdAt ||
          '';
        const dateB =
          b.lastMsg?.createdAt ||
          (b.user as any).joined_at ||
          (b.user as any).created_at ||
          b.user.createdAt ||
          '';

        const timeA = getSafeTimestamp(dateA);
        const timeB = getSafeTimestamp(dateB);
        return timeB - timeA;
      })
      .slice(0, isSearching ? 50 : INBOX_CONVERSATION_LIMIT);
  }, [
    otherUsers,
    groupChats,
    conversations,
    deletedUserIds,
    currentUser?.id,
    chatMessages,
    isChatPinned,
    searchQuery,
    isOfficialEvaAccount,
  ]);

  return (
    <div
      id="eva-messages-scroll-container"
      dir="rtl"
      className="w-full max-w-full overflow-x-hidden h-[100dvh] overflow-y-auto scroll-container bg-white dark:bg-black pt-16 pb-6 select-none transition-colors duration-200"
    >
      {/* Sleek Compact Search & New Group Row */}
      <div className="w-full max-w-full px-4 pt-3 pb-2 flex items-center gap-2.5 overflow-hidden">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث..."
            aria-label="بحث في المحادثات"
            className="w-full min-w-0 h-10 pr-10 pl-8 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] border border-zinc-200/80 dark:border-white/[0.06] text-[14px] text-[#09090B] dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:border-purple-400 dark:focus:border-fuchsia-500/40 focus:bg-white dark:focus:bg-white/[0.08] focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="مسح البحث"
              className="absolute left-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-zinc-500 hover:text-[#09090B] hover:bg-zinc-200/80 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setIsCreateGroupModalOpen(true)}
          className="h-10 px-3.5 rounded-full bg-[#F4F4F8] hover:bg-zinc-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] border border-zinc-200/80 dark:border-white/[0.07] text-[13px] font-medium text-[#09090B] dark:text-zinc-200 flex items-center gap-1.5 shrink-0 active:scale-95 transition-all cursor-pointer whitespace-nowrap"
          title="إنشاء مجموعة"
        >
          <Users className="w-4 h-4 text-purple-600 dark:text-fuchsia-400 shrink-0" />
          <span>مجموعة جديدة</span>
        </button>
      </div>

      {/* Official EVA Owner Inbox Indicator (run.egg@gmail.com) */}
      {isOfficialEvaAccount && (
        <div className="w-full max-w-full px-4 pt-1 pb-1 overflow-hidden">
          <div className="w-full max-w-full overflow-hidden flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-400/20">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Sparkles className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-400 shrink-0" />
              <span className="text-xs font-semibold text-purple-900 dark:text-purple-100 truncate">
                صندوق محادثات {evaName} الرسمي
              </span>
              <OfficialEvaBadge size="xs" />
            </div>
            <span className="text-[11px] text-purple-700 dark:text-purple-200/80 tabular-nums shrink-0 whitespace-nowrap">
              أحدث {filteredConversations.length} محادثة
            </span>
          </div>
        </div>
      )}

      {/* Create Group Modal */}
      <CreateGroupModal
        isOpen={isCreateGroupModalOpen}
        onClose={() => setIsCreateGroupModalOpen(false)}
        onGroupCreated={(groupEntity) => {
          setGroupChats((prev) => {
            const saved = loadSavedGroupChats(currentUser?.id);
            const map = new Map<string, GroupChatRecord>();
            prev.forEach((g) => map.set(String(g.id), g));
            saved.forEach((g) => map.set(String(g.id), g));
            return Array.from(map.values());
          });
          openChatWithUser(groupEntity);
        }}
      />

      {/* THE CONTEXT MENU BACKDROP */}
      {activeContextMenuId && (
        <div
          className="fixed inset-0 z-[90000] bg-black/50 backdrop-blur-[3px] transition-all duration-300"
          onClick={() => {
            setActiveContextMenuId(null);
            setSelectedChatUser(null);
          }}
        ></div>
      )}

      {/* THE CHAT LIST (Clean Instagram / iOS Messages OLED Flow) */}
      <div className="relative flex flex-col w-full max-w-full overflow-x-hidden pt-2 pb-20 space-y-1">
        {isInitialLoading && filteredConversations.length === 0 ? (
          <div className="flex flex-col w-full max-w-full overflow-hidden px-4 space-y-1">
            {[...Array(7)].map((_, i) => (
              <div key={i} className="flex items-center gap-3.5 py-2.5 w-full max-w-full overflow-hidden animate-pulse">
                <div className="w-[54px] h-[54px] rounded-full bg-zinc-200 dark:bg-white/[0.06] shrink-0" />
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="h-3.5 bg-zinc-200 dark:bg-white/[0.08] rounded-full w-32" />
                  <div className="h-3 bg-zinc-100 dark:bg-white/[0.05] rounded-full w-48" />
                </div>
                <div className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-white/[0.04] shrink-0" />
              </div>
            ))}
          </div>
        ) : filteredConversations.length === 0 ? (
          searchQuery.trim() ? (
            <div className="py-20 px-6 text-center flex flex-col items-center justify-center gap-3.5">
              <div className="w-14 h-14 rounded-full bg-[#F4F4F8] dark:bg-white/[0.05] border border-zinc-200/80 dark:border-white/[0.07] flex items-center justify-center text-zinc-500 dark:text-zinc-400">
                <Search className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[15.5px] font-bold text-[#09090B] dark:text-white">
                  لا توجد نتائج مطابقة
                </h3>
                <p className="text-[13px] text-zinc-500 dark:text-white/45 max-w-[260px] mx-auto leading-relaxed">
                  جرّب البحث باسم أو معرف مختلف للتواصل.
                </p>
              </div>
            </div>
          ) : (
            <div className="py-20 px-6 text-center flex flex-col items-center justify-center gap-3.5">
              <div className="w-14 h-14 rounded-full bg-[#F4F4F8] dark:bg-white/[0.05] border border-zinc-200/80 dark:border-white/[0.07] flex items-center justify-center text-zinc-500 dark:text-zinc-400">
                <MessageCircle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[15.5px] font-bold text-[#09090B] dark:text-white">
                  لا توجد رسائل بعد
                </h3>
                <p className="text-[13px] text-zinc-500 dark:text-white/45 max-w-[270px] mx-auto leading-relaxed">
                  ابدأ محادثة جديدة مع أصدقائك أو ابحث عن مستخدم للتواصل.
                </p>
              </div>
            </div>
          )
        ) : (
          filteredConversations.map(({ user, lastMsg, unreadCount, isPinned }) => {
            const isActive = activeContextMenuId === user.id;
            const isGroupRow = Boolean((user as any).isGroup || (user as any).type === 'group');
            const rawPreviewInput = lastMsg ? (lastMsg.text || (lastMsg as any).content || '') : '';
            const isRunReplyPreview = isRunAiReply(rawPreviewInput);
            const previewText = formatChatPreview(lastMsg);

            const lastMessageSenderId = lastMsg
              ? String(lastMsg.senderId || (lastMsg as any).sender_id || '')
              : '';
            const currentUserIdStr = String(currentUser?.id || '');
            const isSentByMe = Boolean(
              lastMsg && !isRunReplyPreview && lastMessageSenderId === currentUserIdStr
            );
            const isUnread = unreadCount > 0;
            const timeAgoText = lastMsg?.createdAt ? formatInstaTime(lastMsg.createdAt) : '';
            const rowRoomId = buildWatchRoomId(currentUserIdStr, String(user.id), isGroupRow);
            const activeWatchRoom = rowRoomId ? activeWatchRooms[rowRoomId] || null : null;
            const isLiveWatch = Boolean(activeWatchRoom);

            return (
              /* CRITICAL Z-INDEX FIX: Active row sits above context-menu backdrop */
              <div
                key={user.id}
                className={`w-full max-w-full ${isActive ? 'relative z-[90001]' : 'relative z-10'}`}
              >
                {/* INDIVIDUAL CHAT ROW */}
                <div
                  onTouchStart={() => handleTouchStartChat(user)}
                  onTouchEnd={handleTouchEndChat}
                  onTouchMove={handleTouchEndChat}
                  onMouseDown={() => handleTouchStartChat(user)}
                  onMouseUp={handleTouchEndChat}
                  onMouseLeave={handleTouchEndChat}
                  onContextMenu={(e) => handleContextMenuChat(e, user)}
                  onClick={() => {
                    handleTouchEndChat();
                    if (longPressTriggeredRef.current) {
                      longPressTriggeredRef.current = false;
                      return;
                    }
                    if (isActive || activeContextMenuId) {
                      setActiveContextMenuId(null);
                      setSelectedChatUser(null);
                    } else {
                      markChatAsRead(String(user.id));
                      openChatWithUser(user);
                    }
                  }}
                  className={`flex items-center gap-3.5 rounded-2xl transition-all cursor-pointer smooth-gpu ${
                    isActive
                      ? 'mx-2 px-3 py-3 bg-[#F4F4F8] dark:bg-[#141418] ring-1 ring-fuchsia-500/40 shadow-lg dark:shadow-[0_12px_36px_rgba(0,0,0,0.7)]'
                      : isLiveWatch
                      ? 'mx-2 px-3 py-3 bg-purple-500/[0.08] border border-purple-500/25 hover:bg-purple-500/[0.12] active:bg-purple-500/[0.16]'
                      : isUnread
                      ? 'mx-2 px-3 py-3 bg-zinc-100/90 border border-zinc-200/80 hover:bg-zinc-100 active:bg-zinc-200/70 dark:bg-white/[0.05] dark:border-white/[0.07] dark:hover:bg-white/[0.07] dark:active:bg-white/[0.09]'
                      : 'mx-1 px-4 py-3 bg-transparent border border-transparent hover:bg-zinc-50 active:bg-zinc-100 dark:hover:bg-white/[0.03] dark:active:bg-white/[0.05]'
                  }`}
                >
                  {/* Right (Avatar) */}
                  {isGroupRow ? (
                    (() => {
                      const memberIds: string[] = Array.isArray((user as any).participants)
                        ? (user as any).participants.map(String)
                        : [];
                      const groupMembers = memberIds
                        .filter((uid) => uid !== currentUserIdStr)
                        .slice(0, 3)
                        .map((uid) => users.find((u) => String(u.id) === uid))
                        .filter(Boolean)
                        .map((u) => ({
                          id: u!.id,
                          username: getUserDisplayName(u!),
                          avatar: u!.avatar || (u as any).avatar_url,
                        }));
                      return (
                        <div className="relative shrink-0">
                          <GroupAvatar
                            avatarUrl={(user as any).avatar_url || user.avatar}
                            groupName={(user as any).group_name || user.username}
                            members={groupMembers}
                            size="lg"
                            showGroupBadge={!isLiveWatch}
                          />
                          {isLiveWatch && (
                            <span className="absolute bottom-0 left-0 z-10 flex h-3.5 w-3.5">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                              <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-400 ring-2 ring-white dark:ring-[#050507]" />
                            </span>
                          )}
                        </div>
                      );
                    })()
                  ) : (() => {
                    const activeStory = getUserActiveStory(user.id);
                    const canSeeStatus = currentUser?.show_online_status !== false;
                    const isOnline = canSeeStatus && isUserOnline(user);
                    const avatarSrc = getAvatarOrDefault(
                      user.avatar || (user as any).avatar_url,
                      user.username || (user as any).name,
                      user.id
                    );

                    return (
                      <div className="relative w-[54px] h-[54px] shrink-0">
                        {activeStory ? (
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              setActiveStory(activeStory);
                            }}
                            className={`w-[54px] h-[54px] rounded-full ${getStoryRingClass(
                              isStoryViewedLocal(activeStory.id)
                            )} cursor-pointer`}
                            title="عرض القصة"
                          >
                            <div className={`w-full h-full rounded-full ${STORY_RING_CUTOUT_CLASS} overflow-hidden`}>
                              <img
                                src={avatarSrc}
                                alt={getUserDisplayName(user)}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  const target = e.currentTarget;
                                  if (target.src !== DEFAULT_USER_AVATAR_SVG) {
                                    target.src = DEFAULT_USER_AVATAR_SVG;
                                  }
                                }}
                                className="w-full h-full object-cover rounded-full"
                              />
                            </div>
                          </div>
                        ) : (
                          <img
                            src={avatarSrc}
                            alt={getUserDisplayName(user)}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              const target = e.currentTarget;
                              if (target.src !== DEFAULT_USER_AVATAR_SVG) {
                                target.src = DEFAULT_USER_AVATAR_SVG;
                              }
                            }}
                            className="w-[54px] h-[54px] rounded-full object-cover shrink-0 bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-white/[0.06]"
                          />
                        )}

                        {isLiveWatch ? (
                          <span className="absolute bottom-0 left-0 z-10 flex h-3.5 w-3.5">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                            <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-400 ring-2 ring-white dark:ring-[#050507]" />
                          </span>
                        ) : (
                          isOnline && (
                            <span className="absolute bottom-0 left-0 z-10 w-3.5 h-3.5 rounded-full bg-emerald-500 border-[2.5px] border-white dark:border-black" />
                          )
                        )}
                      </div>
                    );
                  })()}

                  {/* Center (Clean 2-Line Stack — Zero Redundant @username) */}
                  <div className="flex-1 min-w-0 flex flex-col justify-center">
                    {/* Line 1: Display Name + Subtle вιѕнσ Level Pill */}
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`text-[15px] truncate leading-snug ${
                          isUnread
                            ? 'text-[#09090B] dark:text-white font-bold'
                            : 'text-[#09090B]/85 dark:text-white/85 font-medium'
                        }`}
                      >
                        {isGroupRow
                          ? (user as any).group_name || user.username
                          : getUserDisplayName(user)}
                      </span>
                      {!isGroupRow && isOfficialEvaUser(user.id, user.email) && (
                        <OfficialEvaBadge size="xs" />
                      )}
                      {isGroupRow && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-purple-100 text-purple-700 border border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-400/20 tabular-nums shrink-0 whitespace-nowrap">
                          {Array.isArray((user as any).participants) ? (user as any).participants.length : 1} أعضاء
                        </span>
                      )}
                      {isPinned && (
                        <Pin className="w-3 h-3 text-purple-600 dark:text-purple-400/80 shrink-0" />
                      )}
                    </div>

                    {/* Line 2: Clean Single-Line Last Message Preview + Relative Time (or Live Typing Indicator) */}
                    {(() => {
                      const rowConvId = buildTypingConversationId(
                        currentUserIdStr,
                        String(user.id),
                        isGroupRow
                      );
                      const activeRowTypers = (typingUsersByChat[rowConvId] || []).filter(
                        (entry) => String(entry.userId) !== currentUserIdStr
                      );

                      if (activeRowTypers.length > 0) {
                        const firstTyper = activeRowTypers[0];
                        const typerDisplayName =
                          firstTyper.userName ||
                          getUserDisplayName(
                            users.find((u) => String(u.id) === String(firstTyper.userId)) ||
                              ({ username: 'عضو' } as EvaUser)
                          );
                        return (
                          <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
                            <span className="text-[13px] font-medium text-[#9333EA] dark:text-[#E879F9] animate-pulse truncate min-w-0 text-right">
                              {isGroupRow ? `${typerDisplayName} يكتب الآن...` : 'جارٍ الكتابة...'}
                            </span>
                          </div>
                        );
                      }

                      if (isLiveWatch && activeWatchRoom) {
                        return (
                          <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
                            <span className="relative flex h-2 w-2 shrink-0">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                            </span>
                            <span className="text-[12.5px] font-semibold text-purple-700 dark:text-purple-300 shrink-0 whitespace-nowrap">
                              غرفة مشاهدة مباشرة
                            </span>
                            {activeWatchRoom.title && (
                              <span className="text-[12px] font-medium text-purple-600/80 dark:text-white/65 truncate min-w-0">
                                · {activeWatchRoom.title}
                              </span>
                            )}
                          </div>
                        );
                      }

                      const isSystemPreview = Boolean(
                        isGroupRow &&
                          parseGroupSystemEvent(
                            rawPreviewInput,
                            (lastMsg as any)?.message_type || lastMsg?.messageType
                          )
                      );
                      const groupSenderProfile =
                        isGroupRow && !isSystemPreview && lastMessageSenderId && !isSentByMe && !isRunReplyPreview
                          ? users.find((u) => String(u.id) === lastMessageSenderId)
                          : null;
                      const groupSenderPrefix =
                        !isGroupRow || isSystemPreview || isRunReplyPreview || !lastMsg
                          ? ''
                          : isSentByMe
                          ? 'أنت: '
                          : groupSenderProfile
                          ? `${getUserDisplayName(groupSenderProfile)}: `
                          : (lastMsg as any)?.sender_name
                          ? `${(lastMsg as any).sender_name}: `
                          : 'عضو: ';

                      return (
                        <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
                          <span
                            className={`text-[13.5px] truncate min-w-0 text-right ${
                              isUnread
                                ? 'text-[#09090B] dark:text-white font-semibold'
                                : 'text-zinc-500 dark:text-white/45 font-normal'
                            }`}
                          >
                            {isGroupRow ? groupSenderPrefix : isSentByMe ? 'أنت: ' : ''}
                            {previewText || 'النقر لبدء المحادثة'}
                          </span>
                          {timeAgoText && (
                            <span
                              className={`text-[12px] shrink-0 whitespace-nowrap tabular-nums ${
                                isUnread
                                  ? 'text-[#FF3B30] font-semibold'
                                  : 'text-zinc-400 dark:text-white/35 font-normal'
                              }`}
                            >
                              · {timeAgoText}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Left Controls: Unread Red Pill + Quick Join Watch Party OR Camera Shortcut */}
                  <div className="flex items-center gap-3 shrink-0">
                    {isUnread && (
                      <span
                        aria-label={`${unreadCount} رسائل غير مقروءة`}
                        className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#FF3B30] text-white text-[11px] font-bold flex items-center justify-center shadow-[0_0_10px_rgba(255,59,48,0.45)] tabular-nums leading-none"
                      >
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                    {isLiveWatch ? (
                      <button
                        type="button"
                        aria-label={`انضمام إلى غرفة المشاهدة مع ${getUserDisplayName(user)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (activeContextMenuId) {
                            setActiveContextMenuId(null);
                            setSelectedChatUser(null);
                            return;
                          }
                          markChatAsRead(String(user.id));
                          requestAutoJoinWatchPartyForChat(rowRoomId);
                          openChatWithUser(user);
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#C026D3] text-white text-[12px] font-bold shadow-[0_0_12px_rgba(147,51,234,0.45)] active:scale-95 transition-transform shrink-0 cursor-pointer whitespace-nowrap"
                      >
                        انضمام
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={`فتح كاميرا بيشو مع ${getUserDisplayName(user)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (activeContextMenuId) {
                            setActiveContextMenuId(null);
                            setSelectedChatUser(null);
                            return;
                          }
                          markChatAsRead(String(user.id));
                          requestAutoOpenCameraForChat(String(user.id));
                          openChatWithUser(user);
                        }}
                        className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-400 hover:text-[#A855F7] hover:bg-violet-500/10 dark:text-white/50 dark:hover:text-[#A855F7] dark:hover:bg-[#A855F7]/15 active:scale-90 transition-all shrink-0 cursor-pointer"
                      >
                        <CameraIcon className="w-[20px] h-[20px] stroke-[1.75]" />
                      </button>
                    )}
                  </div>
                </div>

                {/* THE OPTIONS MENU (Appears below the active chat row - Refined and Compact) */}
                {isActive && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-[105%] left-1/2 -translate-x-1/2 w-[260px] bg-white dark:bg-[#141418] rounded-2xl p-1.5 z-[90002] shadow-2xl border border-zinc-200 dark:border-white/10 animate-in fade-in zoom-in duration-200"
                  >
                    {/* User Name Header */}
                    <div className="text-[#09090B] dark:text-white text-center py-1.5 font-semibold text-[13px] border-b border-zinc-200/80 dark:border-white/10 mb-1.5 opacity-90">
                      {user.username}
                    </div>

                    {/* Options List */}
                    <div className="flex flex-col gap-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          const partnerId = user.id;
                          setChatMessages((prev: EvaChatMessage[]) => {
                            let lastIncomingIdx = -1;
                            const myIdStr = String(currentUser?.id || '');
                            const otherIdStr = String(partnerId);
                            for (let i = prev.length - 1; i >= 0; i--) {
                              if (String(prev[i].senderId) === otherIdStr && String(prev[i].receiverId) === myIdStr) {
                                lastIncomingIdx = i;
                                break;
                              }
                            }
                            if (lastIncomingIdx === -1) return prev;
                            const updated = [...prev];
                            updated[lastIncomingIdx] = { ...updated[lastIncomingIdx], isRead: false, readAt: undefined };
                            return updated;
                          });
                          showToast('تم تمييز المحادثة كغير مقروءة 🔵', undefined, 'info');
                          setActiveContextMenuId(null);
                          setSelectedChatUser(null);
                        }}
                        className="w-full flex justify-end items-center gap-3 px-4 py-2.5 text-[#09090B] dark:text-white hover:bg-zinc-100 dark:hover:bg-white/10 rounded-xl transition-colors"
                      >
                        <span className="text-[14px]">تمييز كغير مقروء</span>
                        <MessageCircle className="w-4 h-4 text-blue-500 dark:text-blue-400" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          togglePinChat(user.id);
                          setActiveContextMenuId(null);
                          setSelectedChatUser(null);
                        }}
                        className="w-full flex justify-end items-center gap-3 px-4 py-2.5 text-[#09090B] dark:text-white hover:bg-zinc-100 dark:hover:bg-white/10 rounded-xl transition-colors"
                      >
                        <span className="text-[14px]">
                          {isChatPinned(user.id) ? 'إلغاء التثبيت' : 'تثبيت المحادثة'}
                        </span>
                        <Pin className="w-4 h-4 text-zinc-500 dark:text-gray-300" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setChatDeleteConfirmUser(user);
                          setActiveContextMenuId(null);
                          setSelectedChatUser(null);
                        }}
                        className="w-full flex justify-end items-center gap-3 px-4 py-2.5 text-red-600 dark:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-xl transition-colors"
                      >
                        <span className="text-[14px]">حذف المحادثة</span>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Confirm Delete Conversation Modal */}
      {chatDeleteConfirmUser && (
        <div
          onClick={() => setChatDeleteConfirmUser(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-md animate-in fade-in duration-150 select-none"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#121214] border border-zinc-200 dark:border-zinc-800 p-5 shadow-2xl text-start space-y-4"
          >
            <div className="flex items-center gap-3 text-red-500">
              <div className="p-2.5 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/30">
                <Trash2 className="w-5 h-5 text-red-500" />
              </div>
              <h3 className="text-base font-bold text-[#09090B] dark:text-white">حذف المحادثة بالكامل؟</h3>
            </div>

            <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
              هل أنت متأكد من حذف هذه المحادثة مع{' '}
              <span className="text-[#09090B] dark:text-white font-bold">{chatDeleteConfirmUser.username}</span>؟ سيتم مسح سجل الرسائل بينكما بالكامل.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setChatDeleteConfirmUser(null)}
                className="px-4 py-2 text-xs font-semibold text-zinc-600 hover:text-[#09090B] bg-zinc-100 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:text-white rounded-xl dark:bg-zinc-800/80 transition-colors cursor-pointer"
              >
                إلغاء
              </button>

              <button
                type="button"
                onClick={async () => {
                  const targetUser = chatDeleteConfirmUser;
                  setChatDeleteConfirmUser(null);

                  const myIdStr = String(currentUser?.id || '');
                  const otherIdStr = String(targetUser.id);

                  setChatMessages((prev: EvaChatMessage[]) =>
                    prev.filter((m) => {
                      const isBetween =
                        (m.senderId === myIdStr && m.receiverId === otherIdStr) ||
                        (m.senderId === otherIdStr && m.receiverId === myIdStr);
                      return !isBetween;
                    })
                  );

                  setDeletedUserIds((prev) => {
                    const next = new Set(prev);
                    next.add(targetUser.id);
                    try {
                      localStorage.setItem(`eva_deleted_chats_${currentUser?.id}`, JSON.stringify(Array.from(next)));
                    } catch {}
                    return next;
                  });

                  const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
                  if (client && supabaseConfig.mode === 'live') {
                    const convId = [myIdStr, otherIdStr].sort().join('_');
                    try {
                      await client
                        .from('messages')
                        .delete()
                        .or(`conversation_id.eq.${convId},and(sender_id.eq.${myIdStr},receiver_id.eq.${otherIdStr}),and(sender_id.eq.${otherIdStr},receiver_id.eq.${myIdStr})`);
                    } catch {}
                    try {
                      await client
                        .from('eva_messages')
                        .delete()
                        .or(`conversation_id.eq.${convId},and(sender_id.eq.${myIdStr},receiver_id.eq.${otherIdStr}),and(sender_id.eq.${otherIdStr},receiver_id.eq.${myIdStr})`);
                    } catch {}
                  }

                  showToast('تم حذف المحادثة بنجاح ✨', undefined, 'success');
                }}
                className="px-4 py-2 text-xs font-bold text-white rounded-xl bg-red-600 hover:bg-red-500 transition-colors shadow-lg shadow-red-600/30 cursor-pointer"
              >
                تأكيد الحذف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Select User to Start Chat Modal */}
      {isSelectUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-150">
          <div className="w-full max-w-sm rounded-3xl py-4 bg-white dark:bg-[#121214] shadow-2xl space-y-2">
            <div className="flex items-center justify-between px-5 pb-2">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-blue-500" />
                <span>اختر عضواً لبدء المحادثة</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsSelectUserModalOpen(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto w-full flex flex-col scroll-container smooth-gpu">
              {otherUsers.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-400 font-medium">
                  لا يوجد مستخدمون مسجلون حالياً
                </div>
              ) : (
                otherUsers.map((u) => (
                  <div
                    key={u.id}
                    onClick={() => {
                      setIsSelectUserModalOpen(false);
                      openChatWithUser(u);
                    }}
                    className="w-full flex items-center justify-between px-5 py-3 cursor-pointer transition-colors duration-200 active:bg-gray-100 dark:active:bg-white/10 hover:bg-gray-50/50 dark:hover:bg-white/5 tap-effect"
                  >
                    <div className="flex items-center gap-4">
                      <img
                        src={getAvatarOrDefault(u.avatar || (u as any).avatar_url)}
                        alt="User Avatar"
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (target.src !== DEFAULT_USER_AVATAR_SVG) {
                            target.src = DEFAULT_USER_AVATAR_SVG;
                          }
                        }}
                        className="w-[52px] h-[52px] rounded-full object-cover border border-gray-100 dark:border-zinc-800"
                      />
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-gray-900 dark:text-white text-[15px] truncate max-w-[155px]">
                            {getUserDisplayName(u)}
                          </span>
                          {isOfficialEvaUser(u.id, u.email) && <OfficialEvaBadge size="xs" />}
                        </div>
                        <UsernameHandle
                          value={u}
                          variant="subtle"
                          className="truncate max-w-[180px] mt-0.5"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-label={`فتح كاميرا بيشو مع ${getUserDisplayName(u)}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsSelectUserModalOpen(false);
                        requestAutoOpenCameraForChat(String(u.id));
                        openChatWithUser(u);
                      }}
                      className="w-10 h-10 rounded-full flex items-center justify-center text-gray-400 hover:text-[#A855F7] hover:bg-[#A855F7]/10 active:scale-90 transition-all cursor-pointer"
                    >
                      <CameraIcon className="w-6 h-6 outline-none" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* EVA AI Companion Full-Screen Chat Modal */}
      {isChatListActive && !isOfficialEvaAccount && (
        <EvaAIChat
          isOpen={isEvaAIChatOpen}
          onClose={() => setIsEvaAIChatOpen(false)}
          onEscapeFakeBan={handleEscapeFakeBanTooltip}
        />
      )}
    </div>
  );
};
