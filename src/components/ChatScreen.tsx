import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useEva } from '../context/EvaContext';
import { EvaChatMessage } from '../types';
import { UserAvatar } from './UserAvatar';
import { getSupabaseClient } from '../lib/supabase';
import { normalizeMessage } from '../lib/normalize';
import {
  Search,
  Send,
  ArrowRight,
  MessageSquare,
  Sparkles,
  Clock,
  UserPlus,
  X,
  MessageCircle,
  MoreVertical,
  Bell,
  BellOff,
  User,
  Copy,
  Edit3,
  Trash2,
  Flag,
  Ban,
  Check,
} from 'lucide-react';

export const ChatScreen: React.FC = () => {
  const {
    currentUser,
    users,
    chatMessages,
    setChatMessages,
    activeChatId,
    setActiveChatId,
    activeChatUser,
    openChatWithUser,
    sendChatMessage,
    markChatAsRead,
    editChatMessage,
    deleteChatMessage,
    toggleMuteUser,
    isUserMuted,
    toggleBlockUser,
    isUserBlocked,
    isUserOnline,
    getUserPresenceText,
    openUserProfile,
    submitReport,
    showToast,
    supabaseConfig,
  } = useEva();

  const [searchQuery, setSearchQuery] = useState('');
  const [inputText, setInputText] = useState('');
  const messageInput = inputText;
  const setMessageInput = setInputText;

  const [isSelectUserModalOpen, setIsSelectUserModalOpen] = useState(false);
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);

  // Long-press Context Menu state
  const [selectedContextMessage, setSelectedContextMessage] = useState<EvaChatMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<EvaChatMessage | null>(null);
  const [reportingMessage, setReportingMessage] = useState<EvaChatMessage | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Auto scroll to bottom of chat messages
  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  };

  // Partner user details if inside chat room
  const chatPartner = activeChatUser || users.find((u) => u.id === activeChatId) || null;
  const activePartner = chatPartner;

  const myId = String(currentUser?.id || '');
  const partnerId = String(chatPartner?.id || activeChatId || '');
  const convId = (myId && partnerId) ? [myId, partnerId].sort().join('_') : '';

  // Mark chat as read when room opens
  useEffect(() => {
    if (!activeChatId) return;
    markChatAsRead(activeChatId);
    scrollToBottom('auto');

    // Auto Mark as Read in Supabase when receiver_id === myId
    const markAsReadInSupabase = async () => {
      if (!myId || !convId) return;
      const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!supabase) return;
      try {
        await supabase
          .from('eva_messages')
          .update({ is_read: true })
          .eq('conversation_id', convId)
          .eq('receiver_id', myId)
          .eq('is_read', false);
      } catch (err) {
        console.warn('Error auto-marking messages as read in Supabase:', err);
      }
    };

    void markAsReadInSupabase();
  }, [activeChatId, myId, convId]);

  // Direct loadMessages using conversation_id
  const loadMessages = useCallback(async () => {
    const sender = String(currentUser?.id || '');
    const receiver = String(chatPartner?.id || activeChatId || '');
    if (!sender || !receiver) return;

    const convId = [sender, receiver].sort().join('_');
    const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) return;

    try {
      const { data, error } = await supabase
        .from('eva_messages')
        .select('*')
        .eq('conversation_id', convId)
        .order('created_at', { ascending: true });

      if (error) {
        console.error('Fetch error:', error);
      }
      if (data) {
        const fetchedMsgs = data.map(normalizeMessage);
        setChatMessages((prev) => {
          const ids = new Set(prev.map((m) => m.id));
          const newToAdd = fetchedMsgs.filter((m) => !ids.has(m.id));
          if (newToAdd.length === 0) {
            return prev.map((m) => {
              const updated = fetchedMsgs.find((fm) => fm.id === m.id);
              return updated ? { ...m, ...updated } : m;
            });
          }
          return [...prev, ...newToAdd];
        });

        // Auto mark as read in Supabase for unread incoming messages
        const hasUnreadIncoming = data.some(
          (m: any) =>
            (String(m.receiver_id || m.recipient_id) === myId) &&
            !m.is_read
        );

        if (hasUnreadIncoming) {
          void supabase
            .from('eva_messages')
            .update({ is_read: true })
            .eq('conversation_id', convId)
            .eq('receiver_id', myId)
            .eq('is_read', false);
        }
      }
    } catch (err) {
      console.warn('loadMessages error:', err);
    }
  }, [currentUser?.id, chatPartner?.id, activeChatId, supabaseConfig, setChatMessages, myId]);

  // تكرار الجلب كل ثانيتين
  useEffect(() => {
    if (!chatPartner?.id && !activeChatId) return;
    loadMessages();
    const timer = setInterval(loadMessages, 2000);
    return () => clearInterval(timer);
  }, [chatPartner?.id, activeChatId, loadMessages]);

  // Real-time Bidirectional Chat Channel Subscription on convId
  useEffect(() => {
    if (!myId || !partnerId) return;

    const client = getSupabaseClient(supabaseConfig);
    if (!client || supabaseConfig.mode !== 'live') return;

    const channelName = `chat_${convId}`;
    const channel = client
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'eva_messages',
        },
        (payload) => {
          const newMsg = payload.new;
          const msgConvId = newMsg.conversation_id || [String(newMsg.sender_id || ''), String(newMsg.receiver_id || newMsg.recipient_id || '')].sort().join('_');
          if (msgConvId === convId) {
            const normalized = normalizeMessage(newMsg);
            setChatMessages((prev) => {
              if (prev.some((m) => m.id === normalized.id)) return prev;
              return [...prev, normalized];
            });
            if (newMsg.sender_id === partnerId) {
              markChatAsRead(partnerId);
              // auto mark as read in Supabase if active in chat
              void client
                .from('eva_messages')
                .update({ is_read: true })
                .eq('id', newMsg.id);
            }
            setTimeout(() => scrollToBottom('smooth'), 50);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'eva_messages',
        },
        (payload) => {
          const updated = payload.new;
          if (updated && updated.id) {
            setChatMessages((prev) =>
              prev.map((m) =>
                m.id === String(updated.id)
                  ? {
                      ...m,
                      isRead: Boolean(updated.is_read),
                      text: updated.content || updated.text || updated.message || m.text,
                    }
                  : m
              )
            );
          }
        }
      )
      .subscribe();

    return () => {
      try {
        client.removeChannel(channel);
      } catch (err) {
        console.warn('Error closing chat room channel:', err);
      }
    };
  }, [myId, partnerId, convId, supabaseConfig, markChatAsRead, setChatMessages]);

  // Helper to filter out system notification records stored in eva_messages
  const isNotifMessage = (m: EvaChatMessage) => {
    const text = m.text || '';
    return text.includes('"isNotification":true') || text.includes('"isNotification": true');
  };

  // Real messages exchanged between currentUser and activePartner (excluding notification records)
  const roomMessages = (activeChatId && currentUser)
    ? chatMessages.filter(
        (m) =>
          !isNotifMessage(m) &&
          (m.conversationId === convId ||
           (m.senderId === myId && m.receiverId === partnerId) ||
           (m.senderId === partnerId && m.receiverId === myId))
      )
    : [];

  // Find the last message sent by currentUser that has been read by partner (Instagram-style seen status)
  const lastReadMyMessageId = [...roomMessages]
    .reverse()
    .find((m) => currentUser && m.senderId === currentUser.id && m.isRead)?.id;

  // Registered users excluding current user
  const otherUsers = users.filter((u) => u.id !== currentUser?.id);

  // Compute active conversation list from real message data (strictly excluding notification records)
  const conversationsWithMessages = otherUsers
    .map((u) => {
      const convId = currentUser ? [String(currentUser.id), String(u.id)].sort().join('_') : '';
      const msgs = chatMessages.filter(
        (m) =>
          !isNotifMessage(m) &&
          (m.conversationId === convId ||
           (currentUser && m.senderId === currentUser.id && m.receiverId === u.id) ||
           (currentUser && m.senderId === u.id && m.receiverId === currentUser.id))
      );

      msgs.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );

      const lastMsg = msgs[0];
      const unreadCount = currentUser ? chatMessages.filter(
        (m) => !isNotifMessage(m) && m.senderId === u.id && m.receiverId === currentUser.id && !m.isRead
      ).length : 0;

      return {
        user: u,
        lastMsg,
        unreadCount,
        lastTime: lastMsg ? new Date(lastMsg.createdAt).getTime() : 0,
      };
    })
    .filter((item) => item.lastMsg !== undefined)
    .sort((a, b) => b.lastTime - a.lastTime);

  // Filter conversations by search query
  const filteredConversations = conversationsWithMessages.filter((item) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      item.user.username.toLowerCase().includes(q) ||
      item.user.handle.toLowerCase().includes(q) ||
      (item.lastMsg && item.lastMsg.text.toLowerCase().includes(q))
    );
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    handleSend(e);
  };

  const handleSend = async (e?: any) => {
    if (e) {
      e.preventDefault?.();
      e.stopPropagation?.();
    }
    const text = messageInput.trim();
    if (!text) return;

    if (isUserBlocked(activeChatId || '')) {
      showToast('لا يمكنك إرسال رسائل لمستخدم قمت بحظره', undefined, 'warning');
      return;
    }

    // If currently editing a message
    if (editingMessage) {
      await editChatMessage(editingMessage.id, text);
      setEditingMessage(null);
      setMessageInput('');
      return;
    }

    const sender = String(currentUser?.id || '');
    const receiver = String(chatPartner?.id || activeChatId || '');

    if (!sender || !receiver) {
      const errText = `تعذر الإرسال: أحد المعرفات مفقود! sender: ${sender} | receiver: ${receiver}`;
      try {
        alert(errText);
      } catch {
        showToast('تعذر الإرسال', errText, 'error');
      }
      return;
    }

    const convId = [sender, receiver].sort().join('_');

    // تنفيذ الحفظ المباشر في السيرفر
    const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase
        .from('eva_messages')
        .insert([
          {
            conversation_id: convId,
            sender_id: sender,
            receiver_id: receiver,
            content: text,
            message: text,
            text: text,
          },
        ])
        .select();

      if (error) {
        try {
          alert('خطأ السيرفر أثناء الإرسال: ' + error.message);
        } catch {
          showToast('خطأ السيرفر أثناء الإرسال', error.message, 'error');
        }
        return;
      }

      // نجاح الإرسال وتحديث الواجهة
      if (data && data.length > 0) {
        const normalized = normalizeMessage(data[0]);
        setChatMessages((prev) => [...prev, normalized]);
      }
    } else {
      try {
        alert('تعذر الاتصال بـ Supabase: تأكد من إعدادات الربط');
      } catch {
        showToast('خطأ', 'تعذر الاتصال بـ Supabase', 'error');
      }
      await sendChatMessage(receiver, text);
    }

    setMessageInput('');
    setTimeout(() => {
      scrollToBottom('smooth');
    }, 50);
  };

  const handleSendMessage = onSubmit;

  const handleCancelEditing = () => {
    setEditingMessage(null);
    setInputText('');
  };

  const formatMessageTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const formatListTime = (dateStr?: string) => {
    if (!dateStr) return '';
    try {
      const diffSec = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
      if (diffSec < 60) return 'الآن';
      if (diffSec < 3600) return `منذ ${Math.floor(diffSec / 60)}د`;
      if (diffSec < 86400) return `منذ ${Math.floor(diffSec / 3600)}س`;
      return `منذ ${Math.floor(diffSec / 86400)}ي`;
    } catch {
      return '';
    }
  };

  // Long-press Touch Handlers (500ms)
  const handleTouchStartMessage = (msg: EvaChatMessage) => {
    longPressTimerRef.current = setTimeout(() => {
      if (navigator.vibrate) {
        try {
          navigator.vibrate(40);
        } catch {}
      }
      setSelectedContextMessage(msg);
    }, 500);
  };

  const handleTouchEndMessage = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleContextMenuMessage = (e: React.MouseEvent, msg: EvaChatMessage) => {
    e.preventDefault();
    setSelectedContextMessage(msg);
  };

  const handleCopyMessage = () => {
    if (selectedContextMessage) {
      navigator.clipboard?.writeText(selectedContextMessage.text);
      showToast('تم نسخ نص الرسالة إلى الحافظة!', undefined, 'success');
      setSelectedContextMessage(null);
    }
  };

  const handleStartEdit = () => {
    if (selectedContextMessage) {
      setEditingMessage(selectedContextMessage);
      setInputText(selectedContextMessage.text);
      setSelectedContextMessage(null);
    }
  };

  const handleDeleteMessage = async () => {
    if (selectedContextMessage) {
      await deleteChatMessage(selectedContextMessage.id);
      setSelectedContextMessage(null);
    }
  };

  const handleConfirmReport = async (category: string) => {
    if (reportingMessage && activePartner) {
      await submitReport(
        'comment',
        reportingMessage.id,
        activePartner.username,
        category,
        `بلاغ عن رسالة في المحادثة: "${reportingMessage.text.slice(0, 50)}"`
      );
      setReportingMessage(null);
      showToast('شكراً، تم استلام بلاغك وستتم مراجعته من الإدارة', undefined, 'success');
    }
  };

  // ================= VIEW 2: ACTIVE CHAT ROOM (غرفة المحادثة) =================
  if (activeChatId && activePartner) {
    const isPartnerOnline = isUserOnline(activePartner);
    const partnerPresence = getUserPresenceText(activePartner);
    const partnerBlocked = isUserBlocked(activePartner.id);
    const partnerMuted = isUserMuted(activePartner.id);

    return (
      <div className="fixed inset-0 z-40 bg-[#07060D] text-slate-100 flex flex-col h-full w-full max-w-xl mx-auto border-x border-violet-500/20">
        {/* Chat Room Header */}
        <header className="sticky top-0 z-30 w-full glass-nav border-b border-violet-500/25 bg-[#0B0A18]/95 backdrop-blur-2xl px-3 py-2.5 flex items-center justify-between gap-3 shadow-md shrink-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {/* Back Button */}
            <button
              type="button"
              onClick={() => {
                setActiveChatId(null);
                setEditingMessage(null);
              }}
              className="p-2 rounded-2xl bg-[#131127] text-violet-300 hover:text-white border border-violet-500/30 hover:border-pink-500/50 transition-all active:scale-95 flex items-center justify-center shrink-0"
              title="العودة لقائمة المحادثات"
            >
              <ArrowRight className="w-5 h-5" />
            </button>

            {/* Avatar with REAL dynamic presence indicator (NO FAKE DOTS!) */}
            <div
              className="relative shrink-0 cursor-pointer"
              onClick={() => openUserProfile(activePartner)}
            >
              <UserAvatar
                name={activePartner.username}
                avatarUrl={activePartner.avatar}
                size="sm"
                isVerified={activePartner.isVerified}
                isVip={activePartner.isVip}
              />
              {/* Only show glowing green dot if REAL status is online (< 2 min) */}
              {isPartnerOnline && (
                <span className="absolute bottom-0 end-0 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0B0A18] animate-pulse" />
              )}
            </div>

            {/* User Info Column */}
            <div
              className="min-w-0 flex-1 cursor-pointer"
              onClick={() => openUserProfile(activePartner)}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-xs font-bold text-white truncate">
                  {activePartner.username}
                </h3>

                {activePartner.level !== undefined && (
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black font-mono text-violet-300 bg-violet-950/80 border border-violet-500/30 shrink-0">
                    LV{activePartner.level}
                  </span>
                )}

                {partnerMuted && (
                  <span className="text-[9px] text-amber-400 bg-amber-950/60 border border-amber-500/30 px-1.5 py-0.2 rounded-full flex items-center gap-1">
                    <BellOff className="w-2.5 h-2.5" />
                    <span>مكتوم</span>
                  </span>
                )}

                {partnerBlocked && (
                  <span className="text-[9px] text-rose-400 bg-rose-950/60 border border-rose-500/30 px-1.5 py-0.2 rounded-full flex items-center gap-1">
                    <Ban className="w-2.5 h-2.5" />
                    <span>محظور</span>
                  </span>
                )}
              </div>

              {/* Dynamic Real Presence Text */}
              <div className="flex items-center gap-1.5 text-[10px] mt-0.5">
                {isPartnerOnline ? (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="text-emerald-400 font-medium">متصل الآن</span>
                  </>
                ) : (
                  <span className="text-slate-400 font-normal">{partnerPresence.text}</span>
                )}
                <span className="text-slate-500 font-mono">({activePartner.handle})</span>
              </div>
            </div>
          </div>

          {/* Three-Dot Context Options Menu (كتم، حظر، ملف شخصي) */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsHeaderMenuOpen(!isHeaderMenuOpen)}
              className="p-2 rounded-2xl bg-[#131127] text-slate-300 hover:text-white border border-violet-500/20 hover:border-violet-500/40 transition-colors"
              title="خيارات المحادثة"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {isHeaderMenuOpen && (
              <div className="absolute end-0 top-11 w-52 rounded-2xl glass-panel border border-violet-500/30 bg-[#0E0C20]/95 backdrop-blur-2xl p-1.5 shadow-2xl z-50 space-y-1 animate-in fade-in zoom-in-95 duration-100">
                {/* 1. View Profile */}
                <button
                  type="button"
                  onClick={() => {
                    setIsHeaderMenuOpen(false);
                    openUserProfile(activePartner);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-slate-200 hover:text-white hover:bg-violet-500/20 rounded-xl transition-colors text-start"
                >
                  <User className="w-3.5 h-3.5 text-blue-400" />
                  <span>عرض الملف الشخصي</span>
                </button>

                {/* 2. Mute/Unmute Notifications */}
                <button
                  type="button"
                  onClick={async () => {
                    setIsHeaderMenuOpen(false);
                    await toggleMuteUser(activePartner.id);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-slate-200 hover:text-white hover:bg-violet-500/20 rounded-xl transition-colors text-start"
                >
                  {partnerMuted ? (
                    <>
                      <Bell className="w-3.5 h-3.5 text-emerald-400" />
                      <span>تشغيل التنبيهات</span>
                    </>
                  ) : (
                    <>
                      <BellOff className="w-3.5 h-3.5 text-amber-400" />
                      <span>كتم الرسائل</span>
                    </>
                  )}
                </button>

                {/* 3. Block/Unblock User */}
                <button
                  type="button"
                  onClick={async () => {
                    setIsHeaderMenuOpen(false);
                    await toggleBlockUser(activePartner.id);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-rose-300 hover:text-rose-100 hover:bg-rose-950/50 rounded-xl transition-colors text-start border-t border-violet-500/15"
                >
                  <Ban className="w-3.5 h-3.5 text-rose-400" />
                  <span>{partnerBlocked ? 'إلغاء حظر المستخدم' : 'حظر المستخدم'}</span>
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Messages Body */}
        <div
          onClick={() => setIsHeaderMenuOpen(false)}
          className="flex-1 overflow-y-auto p-4 space-y-3.5 custom-scrollbar bg-[#080714]"
        >
          <div className="text-center my-2">
            <span className="text-[10px] font-bold text-slate-500 bg-violet-950/40 border border-violet-500/20 px-3 py-1 rounded-full">
              محادثة حقيقية مباشرة مع {activePartner.username}
            </span>
          </div>

          {roomMessages.length === 0 ? (
            <div className="py-16 text-center flex flex-col items-center justify-center gap-2">
              <div className="w-12 h-12 rounded-2xl bg-violet-950/40 border border-violet-500/30 flex items-center justify-center text-pink-400 shadow-inner">
                <MessageSquare className="w-6 h-6" />
              </div>
              <span className="text-xs font-bold text-white mt-1">لا توجد رسائل بعد</span>
              <span className="text-[11px] text-slate-400 max-w-xs">
                ابدأ المحادثة الحقيقية الآن وأرسل أول رسالة!
              </span>
            </div>
          ) : (
            roomMessages.map((msg) => {
              const isMine = currentUser && msg.senderId === currentUser.id;

              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${isMine ? 'justify-start flex-row-reverse' : 'justify-start'}`}
                >
                  {!isMine && (
                    <UserAvatar
                      name={activePartner.username}
                      avatarUrl={activePartner.avatar}
                      size="xs"
                    />
                  )}

                  {/* Message Bubble Column */}
                  <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} max-w-[78%]`}>
                    <div
                      onTouchStart={() => handleTouchStartMessage(msg)}
                      onTouchEnd={handleTouchEndMessage}
                      onTouchMove={handleTouchEndMessage}
                      onMouseDown={() => handleTouchStartMessage(msg)}
                      onMouseUp={handleTouchEndMessage}
                      onMouseLeave={handleTouchEndMessage}
                      onContextMenu={(e) => handleContextMenuMessage(e, msg)}
                      className={`p-3.5 rounded-2xl text-xs leading-relaxed transition-all shadow-md select-text cursor-pointer ${
                        isMine
                          ? 'gradient-neon text-white rounded-tl-none shadow-[0_0_20px_rgba(168,85,247,0.35)] border border-white/20'
                          : 'bg-[#16142B] border border-violet-500/20 text-slate-100 rounded-tr-none'
                      }`}
                    >
                      <p className="whitespace-pre-line font-normal text-xs">{msg.text}</p>

                      <div
                        className={`flex items-center gap-1.5 text-[9px] mt-1.5 ${
                          isMine ? 'text-purple-200 justify-end' : 'text-slate-400 justify-start'
                        }`}
                      >
                        {msg.isEdited && (
                          <span className="italic text-[8px] opacity-80">(معدلة)</span>
                        )}
                        <Clock className="w-2.5 h-2.5 opacity-70" />
                        <span>{formatMessageTime(msg.createdAt)}</span>
                      </div>
                    </div>

                    {/* Instagram-style Seen Status */}
                    {isMine && msg.id === lastReadMyMessageId && (
                      <span className="text-[10px] text-slate-400 font-normal pe-1.5 mt-1 select-none animate-in fade-in duration-200">
                        تمت المشاهدة
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Send Bar OR Blocked Banner */}
        {partnerBlocked ? (
          <div className="sticky bottom-0 z-30 p-3.5 bg-[#120F24]/95 border-t border-rose-500/30 backdrop-blur-2xl flex items-center justify-between gap-3 safe-bottom shrink-0">
            <div className="flex items-center gap-2 text-rose-300 text-xs font-semibold">
              <Ban className="w-4 h-4 shrink-0 text-rose-400" />
              <span>لا يمكنك مراسلة هذا الحساب لأنك قمت بحظره</span>
            </div>
            <button
              type="button"
              onClick={() => toggleBlockUser(activePartner.id)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 text-rose-200 transition-all shrink-0"
            >
              إلغاء الحظر
            </button>
          </div>
        ) : (
          <div className="sticky bottom-0 z-30 bg-[#0A0918]/95 border-t border-violet-500/20 backdrop-blur-2xl safe-bottom shrink-0">
            {/* Editing Message Banner */}
            {editingMessage && (
              <div className="px-3.5 py-1.5 bg-violet-950/70 border-b border-violet-500/30 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-violet-300 truncate">
                  <Edit3 className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                  <span className="font-semibold text-[11px]">تعديل الرسالة:</span>
                  <span className="text-slate-400 truncate text-[11px] max-w-[200px]">{editingMessage.text}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCancelEditing}
                  className="p-1 rounded-lg text-slate-400 hover:text-white"
                  title="إلغاء التعديل"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form onSubmit={onSubmit} className="p-3 flex items-center gap-2">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  editingMessage
                    ? 'اكتب النص المعدل للرسالة...'
                    : `اكتب رسالة إلى ${activePartner.username}...`
                }
                className="flex-1 bg-[#131127] border border-violet-500/30 focus:border-pink-500/60 rounded-full px-4 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-all shadow-inner"
              />

              <button
                type="submit"
                disabled={!inputText.trim()}
                className="w-10 h-10 rounded-full gradient-neon text-white flex items-center justify-center shadow-lg shadow-purple-600/40 hover:scale-105 active:scale-95 disabled:opacity-40 transition-all border border-white/20 shrink-0"
                title={editingMessage ? 'حفظ التعديل' : 'إرسال الرسالة'}
              >
                {editingMessage ? (
                  <Check className="w-4 h-4 stroke-[2.5]" />
                ) : (
                  <Send className="w-4 h-4 stroke-[2.5]" />
                )}
              </button>
            </form>
          </div>
        )}

        {/* Long-Press Message Context Menu Modal */}
        {selectedContextMessage && (
          <div
            onClick={() => setSelectedContextMessage(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-100"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs glass-card rounded-3xl p-4 border border-violet-500/40 bg-[#0E0C22] shadow-2xl space-y-2 animate-in zoom-in-95 duration-100"
            >
              {/* Message Preview */}
              <div className="p-2.5 rounded-2xl bg-[#14122C] border border-violet-500/20 text-xs text-slate-300 max-h-24 overflow-y-auto italic">
                "{selectedContextMessage.text}"
              </div>

              {/* Actions List */}
              <div className="space-y-1 pt-1">
                {/* 1. Copy */}
                <button
                  type="button"
                  onClick={handleCopyMessage}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:text-white hover:bg-violet-500/20 rounded-xl transition-colors text-start"
                >
                  <Copy className="w-4 h-4 text-blue-400" />
                  <span>نسخ النص</span>
                </button>

                {/* 2. Edit (Only for own messages) */}
                {currentUser && selectedContextMessage.senderId === currentUser.id && (
                  <button
                    type="button"
                    onClick={handleStartEdit}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:text-white hover:bg-violet-500/20 rounded-xl transition-colors text-start"
                  >
                    <Edit3 className="w-4 h-4 text-emerald-400" />
                    <span>تعديل الرسالة</span>
                  </button>
                )}

                {/* 3. Delete (Only for own messages) */}
                {currentUser && selectedContextMessage.senderId === currentUser.id && (
                  <button
                    type="button"
                    onClick={handleDeleteMessage}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-rose-300 hover:text-rose-100 hover:bg-rose-950/40 rounded-xl transition-colors text-start"
                  >
                    <Trash2 className="w-4 h-4 text-rose-400" />
                    <span>حذف الرسالة</span>
                  </button>
                )}

                {/* 4. Report (Only for partner messages) */}
                {currentUser && selectedContextMessage.senderId !== currentUser.id && (
                  <button
                    type="button"
                    onClick={() => {
                      setReportingMessage(selectedContextMessage);
                      setSelectedContextMessage(null);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-amber-300 hover:text-amber-100 hover:bg-amber-950/40 rounded-xl transition-colors text-start"
                  >
                    <Flag className="w-4 h-4 text-amber-400" />
                    <span>إبلاغ عن مخالفة</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Report Reason Selector Modal */}
        {reportingMessage && (
          <div
            onClick={() => setReportingMessage(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-100"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm glass-card rounded-3xl p-5 border border-violet-500/40 bg-[#0E0C22] shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-violet-500/20">
                <h4 className="text-xs font-bold text-white flex items-center gap-2">
                  <Flag className="w-4 h-4 text-rose-400" />
                  <span>سبب الإبلاغ عن الرسالة</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setReportingMessage(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                {[
                  { id: 'harassment', label: 'مضايقة أو إساءة شخصية' },
                  { id: 'spam', label: 'رسائل غير مرغوب فيها (سبام)' },
                  { id: 'hate_speech', label: 'خطاب كراهية أو تمييز' },
                  { id: 'inappropriate_media', label: 'محتوى غير لائق أو خادش' },
                  { id: 'other', label: 'سبب آخر' },
                ].map((reason) => (
                  <button
                    key={reason.id}
                    type="button"
                    onClick={() => handleConfirmReport(reason.id)}
                    className="w-full text-start p-2.5 rounded-xl text-xs text-slate-200 bg-[#14122C] hover:bg-violet-950/60 hover:text-white border border-violet-500/15 transition-colors"
                  >
                    {reason.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ================= VIEW 1: CHAT LIST (قائمة المحادثات) =================
  return (
    <div className="py-2 space-y-4">
      {/* Header Bar */}
      <div className="flex items-center justify-between pb-1 border-b border-violet-500/15">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-2xl bg-violet-500/20 text-pink-400 border border-violet-500/30 shadow-[0_0_15px_rgba(236,72,153,0.2)]">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <span>محادثات EVA</span>
              <Sparkles className="w-4 h-4 text-pink-400" />
            </h2>
            <p className="text-[11px] text-slate-400">تواصل حقيقي مع الأعضاء المسجلين في المنصة</p>
          </div>
        </div>

        {/* Start New Chat Button */}
        <button
          type="button"
          onClick={() => setIsSelectUserModalOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold gradient-neon text-white shadow-md shadow-purple-600/30 hover:opacity-95 transition-all"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>محادثة جديدة</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="بحث في المحادثات أو عن الأعضاء..."
          className="w-full bg-[#0E0C1F] border border-violet-500/25 focus:border-pink-500/60 rounded-2xl py-2.5 pr-10 pl-4 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-all shadow-sm"
        />
        <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
      </div>

      {/* Registered Members Row (Real registered members from eva_users with real dynamic presence) */}
      {otherUsers.length > 0 && (
        <div className="glass-panel rounded-2xl p-3 border border-violet-500/15 bg-[#0D0C1A]/80">
          <div className="text-[10px] font-bold text-violet-300 mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <span>الأعضاء المسجلون ({otherUsers.length})</span>
            </div>
            <span className="text-[9px] text-slate-400">
              {otherUsers.filter((u) => isUserOnline(u)).length} متصل الآن
            </span>
          </div>

          <div className="flex items-center gap-3 overflow-x-auto no-scrollbar py-1">
            {otherUsers.map((u) => {
              const online = isUserOnline(u);
              return (
                <div
                  key={u.id}
                  onClick={() => openChatWithUser(u)}
                  className="flex flex-col items-center gap-1 cursor-pointer group shrink-0"
                >
                  <div className="relative group-hover:scale-105 transition-transform">
                    <UserAvatar
                      name={u.username}
                      avatarUrl={u.avatar}
                      size="md"
                      isVip={u.isVip}
                      isVerified={u.isVerified}
                    />
                    {/* Glowing green dot ONLY if online right now (< 2 min) */}
                    {online && (
                      <span className="absolute bottom-0 end-0 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0D0C1A] animate-pulse" />
                    )}
                  </div>
                  <span className="text-[10px] font-semibold text-slate-300 max-w-[64px] truncate group-hover:text-pink-300 transition-colors">
                    {u.username}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Primary Conversations List */}
      <div className="space-y-2">
        <div className="text-xs font-bold text-slate-300 px-1">المحادثات الحالية</div>

        {filteredConversations.length === 0 ? (
          <div className="py-12 glass-card rounded-2xl border border-violet-500/15 text-center flex flex-col items-center justify-center gap-3 p-6">
            <div className="w-12 h-12 rounded-2xl bg-violet-950/40 border border-violet-500/30 flex items-center justify-center text-pink-400">
              <MessageCircle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-white">لا توجد محادثات سابقة بعد</h3>
              <p className="text-[11px] text-slate-400 mt-1 max-w-xs leading-relaxed">
                ابدأ محادثة جديدة الآن مع أي من الأعضاء المسجلين في المنصة!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsSelectUserModalOpen(true)}
              className="mt-1 px-4 py-2 rounded-xl text-xs font-bold gradient-neon text-white shadow-md shadow-purple-600/30 hover:opacity-95 transition-all flex items-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              <span>اختر عضواً وابدأ المحادثة</span>
            </button>
          </div>
        ) : (
          filteredConversations.map(({ user, lastMsg, unreadCount }) => {
            const userOnline = isUserOnline(user);
            const userMuted = isUserMuted(user.id);
            const userBlocked = isUserBlocked(user.id);

            return (
              <div
                key={user.id}
                onClick={() => openChatWithUser(user)}
                className={`p-3 rounded-2xl glass-card border transition-all cursor-pointer flex items-center justify-between gap-3 group hover:scale-[1.01] active:scale-[0.99] ${
                  unreadCount > 0
                    ? 'bg-[#15122E]/90 border-pink-500/40 shadow-[0_0_15px_rgba(236,72,153,0.15)]'
                    : 'bg-[#0D0B1C]/80 border-violet-500/15 hover:border-violet-500/35'
                }`}
              >
                {/* Avatar + Info */}
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="relative shrink-0">
                    <UserAvatar
                      name={user.username}
                      avatarUrl={user.avatar}
                      size="md"
                      isVerified={user.isVerified}
                      isVip={user.isVip}
                    />
                    {/* Real Dynamic Presence Indicator */}
                    {userOnline && (
                      <span className="absolute bottom-0 end-0 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0D0B1C] animate-pulse" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-xs font-bold text-white group-hover:text-pink-300 transition-colors truncate">
                        {user.username}
                      </h3>
                      {user.level !== undefined && (
                        <span className="px-1.5 py-0.2 rounded-full text-[8px] font-bold font-mono text-violet-300 bg-violet-950/80 border border-violet-500/30">
                          LV{user.level}
                        </span>
                      )}
                      {userMuted && (
                        <BellOff className="w-3 h-3 text-amber-400 shrink-0" />
                      )}
                      {userBlocked && (
                        <span className="text-[8px] text-rose-400 font-bold">محظور</span>
                      )}
                    </div>

                    <p
                      className={`text-[11px] truncate mt-0.5 ${
                        unreadCount > 0 ? 'text-pink-200 font-semibold' : 'text-slate-400'
                      }`}
                    >
                      {lastMsg ? (
                        <>
                          {currentUser && lastMsg.senderId === currentUser.id && (
                            <span className="text-violet-400 font-semibold me-1">أنت:</span>
                          )}
                          {lastMsg.text}
                          {lastMsg.isEdited && (
                            <span className="text-[9px] text-slate-500 italic ms-1">(معدلة)</span>
                          )}
                        </>
                      ) : (
                        <span className="text-slate-500 italic">اضغط لبدء المحادثة</span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Timestamp & Unread */}
                <div className="text-end shrink-0 flex flex-col items-end gap-1.5">
                  <span className="text-[9px] text-slate-500 font-mono">
                    {lastMsg ? formatListTime(lastMsg.createdAt) : ''}
                  </span>

                  {unreadCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-r from-rose-500 to-pink-600 text-white font-black text-[9px] flex items-center justify-center shadow-[0_0_10px_rgba(244,63,94,0.8)] animate-pulse">
                      {unreadCount}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal: Select Registered Member to Start Chat */}
      {isSelectUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
          <div className="w-full max-w-sm glass-card rounded-3xl p-5 border border-violet-500/30 bg-[#0C0B1B] shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-violet-500/20">
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-pink-400" />
                <span>اختر عضواً لبدء المحادثة</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsSelectUserModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {otherUsers.map((u) => {
                const online = isUserOnline(u);
                return (
                  <div
                    key={u.id}
                    onClick={() => {
                      setIsSelectUserModalOpen(false);
                      openChatWithUser(u);
                    }}
                    className="p-2.5 rounded-2xl bg-[#121026] border border-violet-500/15 hover:border-violet-500/40 hover:bg-[#181432] cursor-pointer flex items-center justify-between transition-all"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="relative shrink-0">
                        <UserAvatar
                          name={u.username}
                          avatarUrl={u.avatar}
                          size="sm"
                          isVerified={u.isVerified}
                          isVip={u.isVip}
                        />
                        {online && (
                          <span className="absolute bottom-0 end-0 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#121026] animate-pulse" />
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white">{u.username}</span>
                          <span className="text-[9px] text-violet-300 font-mono">LV{u.level}</span>
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono block">{u.handle}</span>
                      </div>
                    </div>

                    <span className="text-[10px] font-bold text-pink-400 bg-pink-950/40 border border-pink-500/30 px-2 py-0.5 rounded-full">
                      محادثة
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
