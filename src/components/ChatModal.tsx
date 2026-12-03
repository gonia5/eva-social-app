import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Send, 
  Heart, 
  Mic, 
  Image as ImageIcon, 
  Check, 
  CheckCheck,
  ChevronRight,
  MoreVertical,
  Sticker,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { ensureCloudinaryUrl } from '../services/cloudinaryService';
import { containsProfanity } from '../lib/profanityFilter';
import { BlockedMessageBubble } from './BlockedMessageBubble';
import Avatar from './common/Avatar';
import { LevelBadge } from './LevelBadge';

interface Message {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  created_at: string;
  is_read?: boolean;
}

interface ChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetUser: {
    id: string;
    username: string;
    avatar_url?: string;
    full_name?: string;
  };
  currentUser: {
    id: string;
    username: string;
    avatarUrl?: string;
  };
}

export const ChatModal: React.FC<ChatModalProps> = ({
  isOpen,
  onClose,
  targetUser,
  currentUser
}) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  
  // قفل أمان مانع للنقرات المزدوجة المتزامنة نهائياً
  const sendingLockRef = useRef<boolean>(false);
  const [isStickerMenuOpen, setIsStickerMenuOpen] = useState(false);
  const [localBlockedMessages, setLocalBlockedMessages] = useState<
    Array<{ id: string; content: string }>
  >([]);

  const handleExpireBlockedMessage = React.useCallback((id: string) => {
    setLocalBlockedMessages((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const chatKey = currentUser?.id && targetUser?.id 
    ? `eva_chat_${[currentUser.id, targetUser.id].sort().join('_')}`
    : '';

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // دالة تنظيف التكرار الصارمة (تعتمد على المعرّف، والمحتوى والوقت المتقارب)
  const sanitizeMessages = (list: Message[]): Message[] => {
    const seenIds = new Set<string>();
    const cleaned: Message[] = [];

    for (const msg of list) {
      if (seenIds.has(msg.id)) continue;

      // منع أي رسالة مطابقة لنفس المرسل ونفس المحتوى بفارق زمني أقل من 3 ثوانٍ
      const isDuplicateContent = cleaned.some(
        m => m.sender_id === msg.sender_id &&
             m.content === msg.content &&
             Math.abs(new Date(m.created_at).getTime() - new Date(msg.created_at).getTime()) < 3000
      );

      if (!isDuplicateContent) {
        seenIds.add(msg.id);
        cleaned.push(msg);
      }
    }
    return cleaned;
  };

  // جلب المحادثات السابقة والاستماع اللحظي الآمن
  useEffect(() => {
    if (!isOpen || !chatKey || !currentUser?.id || !targetUser?.id) return;

    // 1. استرجاع وتنظيف الرسائل المخزنة محلياً فوراً
    const localData = localStorage.getItem(chatKey);
    if (localData) {
      try {
        const parsed = JSON.parse(localData);
        setMessages(sanitizeMessages(parsed));
      } catch (e) {
        console.warn('Local chat parse error:', e);
      }
    }

    // 2. جلب الرسائل من قاعدة البيانات (eva_messages)
    const fetchRemoteMessages = async () => {
      if (!supabase) return;
      try {
        const { data, error } = await supabase
          .from('eva_messages')
          .select('*')
          .or(`sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`)
          .order('created_at', { ascending: true });

        if (!error && data) {
          const convMsgs = data.filter(
            (m: any) =>
              (String(m.sender_id) === String(currentUser.id) && String(m.receiver_id) === String(targetUser.id)) ||
              (String(m.sender_id) === String(targetUser.id) && String(m.receiver_id) === String(currentUser.id))
          );
          const cleaned = sanitizeMessages(convMsgs);
          setMessages(cleaned);
          localStorage.setItem(chatKey, JSON.stringify(cleaned));
          setTimeout(() => scrollToBottom(), 50);
        }
      } catch (err) {
        console.warn('Database fetch error:', err);
      }
    };

    fetchRemoteMessages();

    // 3. مستمع Supabase Realtime ('chat_updates') على جدول eva_messages
    let channel: any = null;
    if (supabase) {
      channel = supabase
        .channel('chat_updates')
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'eva_messages' },
          (payload) => {
            const incoming = payload.new as Message;

            // إذا كانت الرسالة مرسلة من المستخدم الحالي، يتم تجاهلها لأنها عُرضت تفاؤلياً بالفعل
            if (incoming.sender_id === currentUser.id) {
              return;
            }

            // قبول رسائل الطرف الآخر فقط لهذه المحادثة
            if (incoming.sender_id === targetUser.id && incoming.receiver_id === currentUser.id) {
              setMessages(prev => {
                if (prev.some(m => m.id === incoming.id)) return prev;
                const updated = [...prev, incoming];
                localStorage.setItem(chatKey, JSON.stringify(updated));
                return updated;
              });
            }
          }
        )
        .subscribe();
    }

    return () => {
      if (supabase && channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [isOpen, chatKey, currentUser?.id, targetUser?.id]);

  // دالة الإرسال المحمية ضد التكرار والنقرات المزدوجة
  const handleSendMessage = async (customContent?: string) => {
    // التحقق من قفل الأمان لمنع التشغيل المتزامن
    if (sendingLockRef.current) return;

    let textToSend = (customContent || inputText).trim();
    if (!textToSend || !currentUser?.id || !targetUser?.id) return;

    // تفعيل القفل وحالة الإرسال فوراً
    sendingLockRef.current = true;
    setIsSending(true);
    if (!customContent) setInputText('');

    try {
      const isPlainText =
        !textToSend.startsWith('data:') &&
        !textToSend.startsWith('blob:') &&
        !textToSend.startsWith('https://res.cloudinary.com/');

      if (isPlainText && containsProfanity(textToSend)) {
        try {
          navigator.vibrate?.([25, 35, 25]);
        } catch {}
        setLocalBlockedMessages((prev) => [
          ...prev,
          { id: `blocked-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, content: textToSend },
        ]);
        requestAnimationFrame(() => scrollToBottom());
        return;
      }

      if (textToSend.startsWith('data:') || textToSend.startsWith('blob:')) {
        const isVidOrAudio = textToSend.startsWith('data:video/') || textToSend.startsWith('data:audio/');
        textToSend = await ensureCloudinaryUrl(textToSend, isVidOrAudio ? 'video' : 'image');
        if (!textToSend) return;
      }

      if (textToSend.startsWith('data:') || textToSend.startsWith('blob:')) return;

      const uniqueId = crypto.randomUUID();
      const newMsg: Message = {
        id: uniqueId,
        sender_id: currentUser.id,
        receiver_id: targetUser.id,
        content: textToSend,
        created_at: new Date().toISOString(),
        is_read: false
      };

      // إضافة الرسالة مرة واحدة محلياً وتحديث الذاكرة
      setMessages(prev => {
        const sanitized = sanitizeMessages([...prev, newMsg]);
        localStorage.setItem(chatKey, JSON.stringify(sanitized));
        return sanitized;
      });

      // إرسال هادئ إلى قاعدة البيانات
      if (supabase && !textToSend.startsWith('data:') && !textToSend.startsWith('blob:')) {
        const mediaPayload = textToSend.startsWith('https://res.cloudinary.com/')
          ? { ...newMsg, media_url: textToSend }
          : newMsg;
        const { error } = await supabase.from('eva_messages').insert(mediaPayload);
        if (error) {
          await supabase.from('eva_messages').insert(newMsg);
        }
      }
    } catch (err) {
      console.warn('Message sync error:', err);
    } finally {
      setIsSending(false);
      // تحرير القفل بعد مهلة أمان قصيرة لمنع نقرات المتصفح المزدوجة
      setTimeout(() => {
        sendingLockRef.current = false;
      }, 350);
    }
  };

  // فلترة صارمة لمنع ظهور أي فقاعة مكررة في واجهة العرض نهائياً
  const uniqueDisplayMessages = messages.filter((msg, index, self) => {
    return index === self.findIndex((m) => {
      // Match by exact ID
      if (m.id === msg.id) return true;
      // Or match by same sender + same text within a 4-second time window
      const sameSender = m.sender_id === msg.sender_id;
      const sameContent = m.content === msg.content;
      const timeDiff = Math.abs(new Date(m.created_at).getTime() - new Date(msg.created_at).getTime());
      return sameSender && sameContent && timeDiff < 4000;
    });
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#09090b] flex flex-col justify-between overflow-hidden select-none font-sans">
      {/* 1. Header Bar */}
      <div className="w-full px-4 pt-10 pb-3 flex items-center justify-between border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md z-10">
        <button
          type="button"
          onClick={onClose}
          className="p-2 text-zinc-300 hover:text-white active:scale-95 transition-transform cursor-pointer"
        >
          <ChevronRight className="w-6 h-6 rotate-180" />
        </button>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="flex items-center gap-1.5 justify-end">
              <LevelBadge
                user={targetUser}
                level={(targetUser as any)?.level}
                xp={(targetUser as any)?.xp}
                points={(targetUser as any)?.points}
                size="sm"
              />
              <h3 className="text-sm font-bold text-white tracking-wide">{targetUser.username}</h3>
            </div>
            <span className="text-[11px] text-zinc-400 font-medium">نشط الآن</span>
          </div>
          <Avatar src={targetUser.avatar_url} size="sm" hasStoryRing={true} isUnseenStory={false} />
        </div>

        <button type="button" className="p-2 text-zinc-400 hover:text-white cursor-pointer">
          <MoreVertical className="w-5 h-5" />
        </button>
      </div>

      {/* 2. Messages Stream */}
      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3">
        {uniqueDisplayMessages.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 opacity-50 my-auto">
            <Avatar src={targetUser.avatar_url} size="lg" />
            <p className="text-xs text-zinc-400 mt-2">ابدأ المحادثة مع {targetUser.username}</p>
          </div>
        ) : (
          uniqueDisplayMessages.map((msg) => {
            const isMe = msg.sender_id === currentUser.id;
            const timeFormatted = new Date(msg.created_at).toLocaleTimeString('ar-EG', {
              hour: '2-digit',
              minute: '2-digit'
            });

            return (
              <div
                key={msg.id}
                className={`flex w-full ${isMe ? 'justify-start' : 'justify-end'} items-end gap-2`}
              >
                {!isMe && <Avatar src={targetUser.avatar_url} size="xs" />}

                <div
                  className={`max-w-[78%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                    isMe
                      ? 'bg-gradient-to-tr from-purple-600 to-indigo-600 text-white rounded-br-sm shadow-[0_0_15px_rgba(147,51,234,0.3)]'
                      : 'bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-bl-sm'
                  }`}
                >
                  <p className="break-words text-right" dir="auto">{msg.content}</p>
                  <div
                    className={`flex items-center gap-1 mt-1 text-[10px] ${
                      isMe ? 'text-purple-200/80 justify-start' : 'text-zinc-500 justify-end'
                    }`}
                  >
                    <span>{timeFormatted}</span>
                    {isMe && <CheckCheck className="w-3.5 h-3.5 text-purple-200" />}
                  </div>
                </div>
              </div>
            );
          })
        )}
        {localBlockedMessages.map((blocked) => (
          <BlockedMessageBubble
            key={blocked.id}
            id={blocked.id}
            content={blocked.content}
            onExpire={handleExpireBlockedMessage}
          />
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* 3. Bottom Input Bar (عناصر منفصلة بدون وسم form لتفادي إطلاق الأحداث المزدوجة) */}
      <div className="w-full px-4 pt-2 pb-8 border-t border-zinc-800/80 bg-zinc-950/95 backdrop-blur-md">
        {/* Popup Sticker Menu */}
        {isStickerMenuOpen && (
          <div className="mb-2 w-full rounded-2xl bg-[#161618]/96 backdrop-blur-md gpu-layer border border-zinc-800/80 shadow-[0_-8px_30px_rgba(0,0,0,0.6)] overflow-hidden transition-[transform,opacity] duration-200 animate-in fade-in slide-in-from-bottom-2 select-none">
            <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-800/60 bg-zinc-900/50">
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded-md bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
                  <Sticker className="w-3 h-3" />
                </div>
                <span className="text-xs font-semibold text-zinc-200">الملصقات والرموز</span>
                <span className="text-[10px] text-zinc-400 bg-zinc-800 px-1.5 py-0.5 rounded-full border border-zinc-700/40">قريباً</span>
              </div>
              <button
                type="button"
                onClick={() => setIsStickerMenuOpen(false)}
                className="p-1 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800/60 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="h-40 flex flex-col items-center justify-center p-4 text-center">
              <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-2 shadow-inner">
                <Sticker className="w-6 h-6 text-blue-400/80 stroke-[1.5]" />
              </div>
              <p className="text-xs font-semibold text-zinc-200 mb-0.5">قريباً - مجموعة الملصقات</p>
              <p className="text-[11px] text-zinc-500 max-w-xs">حزم ملصقات إيفا التفاعلية قادمة قريباً.</p>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 bg-zinc-900/90 border border-zinc-800 rounded-full px-3 py-1.5 shadow-inner">
          {/* Heart Button */}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleSendMessage('❤️');
            }}
            className="p-1.5 text-red-500 hover:scale-110 active:scale-95 transition-transform cursor-pointer"
          >
            <Heart className="w-5 h-5 fill-red-500" />
          </button>

          {/* Text Input */}
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSendMessage();
              }
            }}
            placeholder="مراسلة..."
            className="flex-1 bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none text-right px-2"
            dir="rtl"
          />

          {/* Action Buttons */}
          <div className="flex items-center gap-1 text-zinc-400">
            {/* Sticker Button */}
            <button
              type="button"
              onClick={() => setIsStickerMenuOpen((prev) => !prev)}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                isStickerMenuOpen ? 'text-blue-400 bg-blue-500/15' : 'hover:text-white'
              }`}
              title="الملصقات"
            >
              <Sticker className="w-5 h-5" />
            </button>

            {inputText.trim().length > 0 ? (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleSendMessage();
                }}
                disabled={isSending}
                className="p-2 rounded-full bg-blue-600 text-white hover:bg-blue-500 active:scale-90 transition-all shadow-md disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4 rotate-180" />
              </button>
            ) : (
              <>
                <button type="button" className="p-1.5 hover:text-white transition-colors cursor-pointer">
                  <Mic className="w-5 h-5" />
                </button>
                <button type="button" className="p-1.5 hover:text-white transition-colors cursor-pointer">
                  <ImageIcon className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatModal;
