import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import { Search, Link2, X, Send, Loader2, Check } from 'lucide-react';
import { EvaUser } from '../types';
import { getSupabaseClient } from '../lib/supabase';
import { normalizeUser } from '../lib/normalize';

export const ShareModal: React.FC = () => {
  const {
    activeShareTarget,
    setActiveShareTarget,
    currentUser,
    users,
    isUserFollowing,
    sendChatMessage,
    showToast,
    requireAuth,
    supabaseConfig,
    setPosts,
    setReels,
  } = useEva();

  const [searchTerm, setSearchTerm] = useState('');
  const [dbUsers, setDbUsers] = useState<EvaUser[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [snapPoint, setSnapPoint] = useState<'half' | 'expanded'>('half');

  // DOM Refs for high-performance 60FPS GPU animations
  const sheetRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Physics & gesture tracking refs
  const isDraggingRef = useRef(false);
  const startYRef = useRef(0);
  const lastYRef = useRef(0);
  const lastTimeRef = useRef(0);
  const velocityRef = useRef(0);
  const currentTranslateYRef = useRef(0);
  const isTouchingListRef = useRef(false);
  const isDismissingRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);

  // Dynamic window dimensions for 65vh half-sheet and 90vh expanded sheet
  const [sheetDimensions, setSheetDimensions] = useState(() => {
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const sheetHeight = Math.round(vh * 0.90);
    const halfHeight = Math.round(vh * 0.65);
    const offsetHalf = sheetHeight - halfHeight;
    return { sheetHeight, halfHeight, offsetHalf };
  });

  useEffect(() => {
    const updateDimensions = () => {
      const vh = window.innerHeight;
      const sheetHeight = Math.round(vh * 0.90);
      const halfHeight = Math.round(vh * 0.65);
      const offsetHalf = sheetHeight - halfHeight;
      setSheetDimensions({ sheetHeight, halfHeight, offsetHalf });
    };
    window.addEventListener('resize', updateDimensions);
    return () => window.removeEventListener('resize', updateDimensions);
  }, []);

  // Programmatic snap to expanded full sheet (e.g., keyboard opened, input focused)
  const snapToExpanded = useCallback(() => {
    if (isDismissingRef.current) return;
    setSnapPoint('expanded');
    currentTranslateYRef.current = 0;
    if (sheetRef.current) {
      sheetRef.current.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)';
      sheetRef.current.style.transform = 'translate3d(0, 0, 0)';
    }
    if (backdropRef.current) {
      backdropRef.current.style.transition = 'opacity 0.18s cubic-bezier(0.22, 1, 0.36, 1)';
      backdropRef.current.style.opacity = '1';
    }
  }, []);

  // Smooth dismiss with native spring slide-out
  const animateDismiss = () => {
    if (isDismissingRef.current) return;
    isDismissingRef.current = true;
    const sheet = sheetRef.current;
    const backdrop = backdropRef.current;
    const { sheetHeight } = sheetDimensions;

    if (sheet) {
      sheet.style.transition = 'transform 0.20s cubic-bezier(0.22, 1, 0.36, 1)';
      sheet.style.transform = `translate3d(0, ${sheetHeight + 50}px, 0)`;
    }
    if (backdrop) {
      backdrop.style.transition = 'opacity 0.18s cubic-bezier(0.22, 1, 0.36, 1)';
      backdrop.style.opacity = '0';
    }

    setTimeout(() => {
      setActiveShareTarget(null);
      isDismissingRef.current = false;
    }, 200);
  };

  // Lock body scroll and trigger entrance animation
  useEffect(() => {
    if (!activeShareTarget) {
      setSearchTerm('');
      setDbUsers([]);
      setSelectedUserIds([]);
      setIsSending(false);
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const { sheetHeight, offsetHalf } = sheetDimensions;
    currentTranslateYRef.current = offsetHalf;
    setSnapPoint('half');
    isDismissingRef.current = false;

    // Initial off-screen positioning for entrance
    if (sheetRef.current && backdropRef.current) {
      sheetRef.current.style.transition = 'none';
      sheetRef.current.style.transform = `translate3d(0, ${sheetHeight + 50}px, 0)`;
      backdropRef.current.style.transition = 'none';
      backdropRef.current.style.opacity = '0';

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (sheetRef.current && backdropRef.current) {
            sheetRef.current.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)';
            sheetRef.current.style.transform = `translate3d(0, ${offsetHalf}px, 0)`;
            backdropRef.current.style.transition = 'opacity 0.18s cubic-bezier(0.22, 1, 0.36, 1)';
            backdropRef.current.style.opacity = '1';
          }
        });
      });
    }

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [activeShareTarget, sheetDimensions]);

  // Mobile virtual keyboard adaptation via visualViewport
  useEffect(() => {
    if (!activeShareTarget) return;
    const vv = window.visualViewport;
    if (!vv) return;

    const handleVisualViewportResize = () => {
      if (window.innerHeight - vv.height > 140) {
        snapToExpanded();
      }
    };

    vv.addEventListener('resize', handleVisualViewportResize, { passive: true });
    vv.addEventListener('scroll', handleVisualViewportResize, { passive: true });
    return () => {
      vv.removeEventListener('resize', handleVisualViewportResize);
      vv.removeEventListener('scroll', handleVisualViewportResize);
    };
  }, [activeShareTarget, snapToExpanded]);

  // Fetch users for share list
  useEffect(() => {
    if (!activeShareTarget) return;

    let isMounted = true;
    const fetchDBUsers = async () => {
      const client = getSupabaseClient(supabaseConfig);
      if (!client || supabaseConfig.mode !== 'live') return;

      try {
        let query = client.from('eva_users').select('*').limit(20);
        if (searchTerm.trim()) {
          const cleanSearch = searchTerm.trim().replace(/^@+/, '');
          query = query.ilike('username', `%${cleanSearch}%`);
        }

        const { data, error } = await query;
        if (!error && data && isMounted) {
          const formatted: EvaUser[] = data.map((u: any) => normalizeUser(u));
          setDbUsers(formatted);
        }
      } catch (err) {
        console.warn('Error fetching users in ShareModal:', err);
      }
    };

    const timer = setTimeout(() => {
      void fetchDBUsers();
    }, 200);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [activeShareTarget, searchTerm, supabaseConfig]);

  // Gesture Mechanics: Touch Start
  const handleTouchStart = (e: React.TouchEvent) => {
    if (isDismissingRef.current) return;
    const touch = e.touches[0];
    startYRef.current = touch.clientY;
    lastYRef.current = touch.clientY;
    lastTimeRef.current = performance.now();
    velocityRef.current = 0;
    isDraggingRef.current = false;

    const targetNode = e.target as Node;
    isTouchingListRef.current = scrollContainerRef.current
      ? scrollContainerRef.current.contains(targetNode)
      : false;
  };

  // Gesture Mechanics: Touch Move (1:1 direct GPU tracking via RAF)
  const handleTouchMove = (e: React.TouchEvent) => {
    if (isDismissingRef.current) return;
    const touch = e.touches[0];
    const currentY = touch.clientY;
    const deltaY = currentY - startYRef.current;
    const now = performance.now();
    const dt = now - lastTimeRef.current;
    if (dt > 0) {
      velocityRef.current = (currentY - lastYRef.current) / dt;
    }
    lastYRef.current = currentY;
    lastTimeRef.current = now;

    const { sheetHeight, offsetHalf } = sheetDimensions;
    const currentBaseY = snapPoint === 'expanded' ? 0 : offsetHalf;

    // Smart Scroll-to-Drag handoff check
    if (isTouchingListRef.current && scrollContainerRef.current) {
      const currentScrollTop = scrollContainerRef.current.scrollTop;
      if (snapPoint === 'expanded') {
        if (currentScrollTop <= 0 && deltaY > 0) {
          isDraggingRef.current = true;
        } else {
          isDraggingRef.current = false;
          return;
        }
      } else {
        if (deltaY < 0 || currentScrollTop <= 0) {
          isDraggingRef.current = true;
        } else {
          isDraggingRef.current = false;
          return;
        }
      }
    }

    if (Math.abs(deltaY) > 4) {
      isDraggingRef.current = true;
    }

    if (!isDraggingRef.current) return;

    if (e.cancelable) {
      e.preventDefault();
    }

    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current);
    }

    rafIdRef.current = requestAnimationFrame(() => {
      let nextY = currentBaseY + deltaY;
      // iOS rubber-band resistance when dragged above expanded top
      if (nextY < 0) {
        nextY = nextY * 0.28;
      }

      if (sheetRef.current) {
        sheetRef.current.style.transition = 'none';
        sheetRef.current.style.transform = `translate3d(0, ${nextY}px, 0)`;
      }

      // Proportional backdrop dimming linked 1:1 to drag distance
      if (backdropRef.current) {
        backdropRef.current.style.transition = 'none';
        const progress = Math.max(0, Math.min(1, 1 - nextY / (sheetHeight * 1.05)));
        backdropRef.current.style.opacity = String(progress);
      }
    });
  };

  // Gesture Mechanics: Touch End (Spring Snapping / Dismiss)
  const handleTouchEnd = () => {
    if (isDismissingRef.current || !isDraggingRef.current) return;
    isDraggingRef.current = false;
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    const { sheetHeight, offsetHalf } = sheetDimensions;
    const currentBaseY = snapPoint === 'expanded' ? 0 : offsetHalf;
    const deltaY = lastYRef.current - startYRef.current;
    const finalY = currentBaseY + deltaY;
    const velocity = velocityRef.current;

    // Dismiss conditions:
    // 1. Fast downward flick (velocity > 0.5 px/ms)
    // 2. Dragged downward past 25% of sheet height
    const dismissThreshold =
      snapPoint === 'expanded' ? sheetHeight * 0.48 : offsetHalf + sheetHeight * 0.22;
    if (velocity > 0.5 || finalY > dismissThreshold) {
      animateDismiss();
      return;
    }

    // Snap to Expanded: upward flick or dragged past midpoint
    const midpoint = offsetHalf / 2;
    let targetSnap: 'half' | 'expanded' = 'half';
    let targetY = offsetHalf;

    if (velocity < -0.4 || finalY < midpoint) {
      targetSnap = 'expanded';
      targetY = 0;
    } else {
      targetSnap = 'half';
      targetY = offsetHalf;
    }

    setSnapPoint(targetSnap);
    currentTranslateYRef.current = targetY;

    if (sheetRef.current) {
      sheetRef.current.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)';
      sheetRef.current.style.transform = `translate3d(0, ${targetY}px, 0)`;
    }
    if (backdropRef.current) {
      backdropRef.current.style.transition = 'opacity 0.18s cubic-bezier(0.22, 1, 0.36, 1)';
      backdropRef.current.style.opacity = '1';
    }
  };

  // Desktop Mouse Drag Support on Drag Handle
  const handleHandleMouseDown = (e: React.MouseEvent) => {
    if (isDismissingRef.current) return;
    e.preventDefault();
    const startMouseY = e.clientY;
    lastYRef.current = e.clientY;
    startYRef.current = e.clientY;
    lastTimeRef.current = performance.now();
    velocityRef.current = 0;
    isDraggingRef.current = true;
    isTouchingListRef.current = false;

    const { sheetHeight, offsetHalf } = sheetDimensions;
    const currentBaseY = snapPoint === 'expanded' ? 0 : offsetHalf;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const currentY = moveEvent.clientY;
      const deltaY = currentY - startMouseY;
      const now = performance.now();
      const dt = now - lastTimeRef.current;
      if (dt > 0) {
        velocityRef.current = (currentY - lastYRef.current) / dt;
      }
      lastYRef.current = currentY;
      lastTimeRef.current = now;

      if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = requestAnimationFrame(() => {
        let nextY = currentBaseY + deltaY;
        if (nextY < 0) nextY = nextY * 0.28;
        if (sheetRef.current) {
          sheetRef.current.style.transition = 'none';
          sheetRef.current.style.transform = `translate3d(0, ${nextY}px, 0)`;
        }
        if (backdropRef.current) {
          backdropRef.current.style.transition = 'none';
          const progress = Math.max(0, Math.min(1, 1 - nextY / (sheetHeight * 1.05)));
          backdropRef.current.style.opacity = String(progress);
        }
      });
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      handleTouchEnd();
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // Combine local & remote users safely
  const allAvailableUsers = Array.from(
    new Map([...users, ...dbUsers].map((u) => [String(u.id || (u as any).user_id || ''), u])).values()
  ).filter((u) => u && String(u.id) !== String(currentUser?.id));

  const cleanSearch = searchTerm.trim().toLowerCase().replace(/^@+/, '');
  const filteredUsers = allAvailableUsers.filter((u) => {
    if (!cleanSearch) return true;
    const un = (u.username || '').toLowerCase();
    const handle = ((u as any).handle || '').toLowerCase();
    return un.includes(cleanSearch) || handle.includes(cleanSearch);
  });

  const sortedUsers = [...filteredUsers].sort((a, b) => {
    const isAFollowed = isUserFollowing(a.id);
    const isBFollowed = isUserFollowing(b.id);
    if (isAFollowed && !isBFollowed) return -1;
    if (!isAFollowed && isBFollowed) return 1;
    return 0;
  });

  const getCleanName = (raw?: string) => {
    if (!raw) return 'user';
    return raw.replace(/^@+/, '').split('@')[0] || 'user';
  };

  const handleToggleRecipient = (e: React.MouseEvent, userId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleCopyLink = () => {
    if (!activeShareTarget) return;
    const isReel = activeShareTarget.type === 'reel';
    const link = `${window.location.origin}/?${isReel ? 'reel' : 'post'}=${activeShareTarget.id}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(link);
    }
    showToast('تم نسخ الرابط بنجاح ✨', undefined, 'success');
    animateDismiss();
  };

  const handleSendShare = () => {
    if (!activeShareTarget || selectedUserIds.length === 0 || isSending) return;

    if (!currentUser?.id) {
      animateDismiss();
      requireAuth('سجّل دخولك لمشاركة المحتوى مع أصدقائك');
      return;
    }

    setIsSending(true);

    const isReel = activeShareTarget.type === 'reel';
    const targetContentId = String(activeShareTarget.id);
    const recipients = [...selectedUserIds];
    const shareIncrement = recipients.length;

    // Update share counts locally
    if (!isReel && setPosts) {
      setPosts((prev: any[]) =>
        prev.map((p) =>
          String(p.id) === targetContentId
            ? { ...p, sharesCount: (p.sharesCount || 0) + shareIncrement }
            : p
        )
      );
    } else if (isReel && setReels) {
      setReels((prev: any[]) =>
        prev.map((r) =>
          String(r.id) === targetContentId
            ? { ...r, sharesCount: (r.sharesCount || 0) + shareIncrement }
            : r
        )
      );
    }

    // Background resilient dispatch (non-blocking)
    const sendInBackground = async () => {
      try {
        const shareUrl = `${window.location.origin}/?${isReel ? 'reel' : 'post'}=${targetContentId}`;
        const shareText = `[EVA_SHARE:${isReel ? 'reel' : 'post'}:${targetContentId}] ${shareUrl}`;
        const senderId = currentUser.id;

        // 1. Send via sendChatMessage if available in context
        recipients.forEach((recipientId) => {
          if (typeof sendChatMessage === 'function') {
            void Promise.resolve(sendChatMessage(recipientId, shareText)).catch(() => {});
          }
        });

        // 2. Persist locally for immediate chat view
        try {
          const localChats = JSON.parse(localStorage.getItem('eva_direct_messages') || '{}');
          recipients.forEach((recipientId) => {
            const thread = localChats[recipientId] || [];
            thread.push({
              id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
              sender_id: senderId,
              receiver_id: recipientId,
              content: shareText,
              created_at: new Date().toISOString(),
            });
            localChats[recipientId] = thread;
          });
          localStorage.setItem('eva_direct_messages', JSON.stringify(localChats));
        } catch (e) {
          console.warn('Local chat storage save note:', e);
        }

        // 3. Asynchronously send to Supabase
        const client = getSupabaseClient(supabaseConfig);
        if (client) {
          const promises = recipients.map(async (recipientId) => {
            const msgRow = {
              sender_id: senderId,
              receiver_id: recipientId,
              content: shareText,
              post_id: targetContentId,
              created_at: new Date().toISOString(),
            };
            try {
              const { error: insErr } = await client.from('eva_messages').insert([
                {
                  sender_id: senderId,
                  receiver_id: recipientId,
                  content: shareText,
                  created_at: msgRow.created_at,
                },
              ]);
              if (insErr) {
                await client.from('messages').insert([msgRow]);
              }
            } catch (dbErr) {
              console.warn('Share insert fallback note:', dbErr);
            }
          });
          await Promise.allSettled(promises);
        }
      } catch (err) {
        console.warn('Silent share dispatch error handled:', err);
      }
    };

    sendInBackground();

    // Fast completion UI flow
    setTimeout(() => {
      showToast('تمت المشاركة بنجاح ✨', undefined, 'success');
      setSelectedUserIds([]);
      setIsSending(false);
      animateDismiss();
    }, 200);
  };

  // Safe early return strictly placed after all hooks and handlers
  if (!activeShareTarget) return null;

  return (
    <div
      ref={backdropRef}
      className="fixed inset-0 z-[9999] flex items-end justify-center bg-black/50 dark:bg-black/80 backdrop-blur-sm select-none p-0 sm:p-4 will-change-[opacity]"
      onClick={animateDismiss}
    >
      <div
        ref={sheetRef}
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#09090b] border-t sm:border border-zinc-200 dark:border-zinc-800/90 p-4 pt-0 pb-0 shadow-2xl flex flex-col relative overflow-hidden will-change-transform"
        style={{
          height: `${sheetDimensions.sheetHeight}px`,
          maxHeight: '88vh',
          transform: `translate3d(0, ${sheetDimensions.offsetHalf}px, 0)`,
        }}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        {/* Drag Handle with touch & mouse interaction */}
        <div
          className="w-full pt-3 pb-2 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none select-none shrink-0"
          onMouseDown={handleHandleMouseDown}
        >
          <div className="w-10 h-1 bg-zinc-300 dark:bg-gray-500/50 rounded-full transition-colors hover:bg-zinc-400 dark:hover:bg-gray-400/70" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-zinc-200/80 dark:border-zinc-800/80 mb-3 px-1 shrink-0">
          <h3 className="text-sm font-bold text-[#09090B] dark:text-white flex items-center gap-2">
            <Send className="w-4 h-4 text-purple-600 dark:text-violet-400" />
            <span>مشاركة {activeShareTarget.type === 'reel' ? 'Bishot' : 'المنشور'}</span>
          </h3>
          <button
            type="button"
            onClick={animateDismiss}
            className="p-1 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search input */}
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-[#F4F4F8] dark:bg-[#121214] border border-zinc-200 dark:border-zinc-800/90 text-xs text-[#09090B] dark:text-white focus-within:border-violet-500/80 transition-colors w-full mb-2 shrink-0">
          <Search className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onFocus={snapToExpanded}
            placeholder="بحث باسم المستخدم..."
            className="w-full bg-transparent text-xs text-[#09090B] dark:text-white placeholder-zinc-500 focus:outline-none"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="text-zinc-500 hover:text-[#09090B] dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Recipients Grid with smooth scroll and handoff */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto min-h-[200px] py-3 no-scrollbar gpu-accelerated overscroll-y-contain"
          style={{
            WebkitOverflowScrolling: 'touch',
            touchAction: 'pan-y',
          }}
        >
          {sortedUsers.length > 0 ? (
            <div className="grid grid-cols-3 gap-y-5 gap-x-2 text-center pb-2">
              {sortedUsers.map((u) => {
                const cleanName = getCleanName(u.username);
                const userIdStr = String(u.id);
                const isSelected = selectedUserIds.includes(userIdStr);

                return (
                  <button
                    key={userIdStr}
                    type="button"
                    disabled={isSending}
                    onClick={(e) => handleToggleRecipient(e, userIdStr)}
                    className="flex flex-col items-center group cursor-pointer active:scale-95 transition-transform disabled:opacity-50"
                  >
                    <div
                      className={`relative shrink-0 transition-all rounded-full ${
                        isSelected
                          ? 'ring-2 ring-purple-500 ring-offset-2 ring-offset-white dark:ring-offset-[#09090b] shadow-[0_0_12px_rgba(168,85,247,0.5)]'
                          : ''
                      }`}
                    >
                      <UserAvatar
                        userId={u.id}
                        name={cleanName}
                        avatarUrl={u.avatar}
                        size="md"
                        clickable={false}
                      />
                      {isSelected && (
                        <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#F472B6] border-2 border-white dark:border-[#09090b] text-white flex items-center justify-center text-[10px] font-bold shadow-md">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </div>
                      )}
                    </div>

                    <span
                      className={`text-xs font-medium truncate max-w-[85px] block mx-auto mt-1.5 transition-colors ${
                        isSelected
                          ? 'text-purple-600 dark:text-purple-300 font-semibold'
                          : 'text-[#09090B] dark:text-white group-hover:text-purple-600 dark:group-hover:text-purple-300'
                      }`}
                    >
                      {cleanName}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-zinc-500">
              لا توجد حسابات مطابقة للبحث
            </div>
          )}
        </div>

        {/* Action bar pinned sticky at bottom */}
        <div className="sticky bottom-0 z-30 bg-white dark:bg-[#09090b] pt-3 pb-6 border-t border-zinc-200/80 dark:border-zinc-800/80 flex flex-col gap-2.5 mt-auto shrink-0 shadow-[0_-8px_20px_rgba(15,23,42,0.06)] dark:shadow-[0_-8px_20px_rgba(0,0,0,0.4)]">
          {selectedUserIds.length > 0 && (
            <button
              type="button"
              onClick={handleSendShare}
              disabled={isSending}
              className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(192,38,211,0.4)] hover:opacity-95 active:scale-98 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4 rotate-180" />
              )}
              <span>{isSending ? 'جارٍ الإرسال...' : `إرسال (${selectedUserIds.length})`}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyLink}
            className="w-full py-2.5 px-4 rounded-2xl bg-[#F4F4F8] hover:bg-zinc-200/80 dark:bg-zinc-900/80 dark:hover:bg-zinc-800/90 border border-zinc-200 dark:border-zinc-800/80 text-[#09090B] dark:text-zinc-300 dark:hover:text-white font-medium text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Link2 className="w-4 h-4 text-purple-600 dark:text-violet-400" />
            <span>نسخ الرابط</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default ShareModal;
