import React, { useState, useEffect, useRef, useCallback } from 'react';
import { X, Heart, Trash2, Loader2, MessageCircle } from 'lucide-react';
import { AnimatedSheet } from './MotionPrimitives';
import { getSupabaseClient, isValidUuid } from '../lib/supabase';
import { useEva } from '../context/EvaContext';
import { getAvatarOrDefault, sanitizeAvatarUrl } from '../lib/normalize';
import {
  sanitizeTextInput,
  TEXT_LIMITS,
  withActionLock,
  canModifyContent,
} from '../lib/security';
import { getCachedProfile, setCachedProfile } from '../lib/profileCache';
import { FounderBadge, isFounderAccount } from './FounderBadge';
import { isDummyUsername, pickAuthenticName, resolveRealAuthorName } from '../lib/usernameUtils';

export interface CommentItem {
  id: string;
  target_id?: string;
  reel_id?: string;
  user_id: string;
  username: string;
  user_avatar?: string;
  content: string;
  likes_count?: number;
  created_at: any;
}

export interface CommentsModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  post?: any;
  reel?: any;
  targetItem?: any;
  currentUser?: any;
  onCommentAdded?: (newCount: number) => void;
  onNavigateProfile?: (userIdOrName: string) => void;
}

const QUICK_EMOJIS = ['❤️', '🔥', '😂', '😍', '👏', '✨'];

function getCleanDisplayName(raw?: string): string {
  const cleaned = String(raw || '').trim().replace(/^@+/, '');
  return !isDummyUsername(cleaned) ? cleaned : 'مستخدم';
}

function getRelativeTime(rawDate: any): string {
  try {
    if (!rawDate) return 'الآن';
    let timeMs = Date.now();
    if (typeof rawDate === 'number') {
      timeMs = rawDate < 10_000_000_000 ? rawDate * 1000 : rawDate;
    } else if (typeof rawDate === 'string') {
      const parsed = Date.parse(rawDate);
      if (!Number.isNaN(parsed)) timeMs = parsed;
    } else if (rawDate && typeof rawDate === 'object') {
      if (typeof rawDate.toDate === 'function') {
        timeMs = rawDate.toDate().getTime();
      } else if (rawDate.seconds) {
        timeMs = rawDate.seconds * 1000;
      }
    }

    const diffSec = Math.max(0, Math.floor((Date.now() - timeMs) / 1000));
    if (diffSec < 60) return 'الآن';
    if (diffSec < 3600) return `منذ ${Math.floor(diffSec / 60)} د`;
    if (diffSec < 86400) return `منذ ${Math.floor(diffSec / 3600)} س`;
    const diffDays = Math.floor(diffSec / 86400);
    if (diffDays < 30) {
      return diffDays === 1 ? 'منذ يوم' : diffDays === 2 ? 'منذ يومين' : `منذ ${diffDays} ي`;
    }
    const diffMonths = Math.floor(diffDays / 30);
    return diffMonths === 1 ? 'منذ شهر' : `منذ ${diffMonths} ش`;
  } catch {
    return 'الآن';
  }
}

export const CommentsModal: React.FC<CommentsModalProps> = ({
  isOpen: propIsOpen,
  onClose,
  post,
  reel,
  targetItem,
  currentUser: propCurrentUser,
  onCommentAdded,
  onNavigateProfile: propOnNavigateProfile,
}) => {
  const eva = useEva();
  const contextPost = eva?.activeCommentsPost;
  const contextUser = eva?.currentUser;
  const contextSession = eva?.session;
  const contextProfilesMap = eva?.profilesMap || {};
  const contextUsers = eva?.users || [];
  const contextSetActiveTab = eva?.setActiveTab;
  const contextCloseModal = eva?.setActiveCommentsPost;
  const contextOpenProfile = eva?.openUserProfile;
  const contextShowToast = eva?.showToast;
  const contextRequireAuth = eva?.requireAuth;
  const registerBackHandler = eva?.registerBackHandler;
  const supabaseConfig = eva?.supabaseConfig;

  const activeItemRaw = targetItem || reel || post || contextPost;
  const lastActiveItemRef = useRef<any>(null);
  if (activeItemRaw) {
    lastActiveItemRef.current = activeItemRaw;
  }
  const activeItem = activeItemRaw || lastActiveItemRef.current;

  const targetId = activeItem?.id ? String(activeItem.id) : '';
  const isReelTarget = Boolean(reel || (!post && activeItem?.video_url) || (!post && activeItem?.videoUrl));
  const ownerId =
    activeItem?.user_id ||
    activeItem?.author_id ||
    activeItem?.authorId ||
    activeItem?.author?.id ||
    '';

  const currentUser = propCurrentUser || contextUser;
  const onNavigateProfile = propOnNavigateProfile || contextOpenProfile;
  const isModalOpen = propIsOpen !== undefined ? propIsOpen : Boolean(contextPost);

  const blockedSet = React.useMemo(() => {
    const s = new Set<string>();
    (eva?.blockedUsers || []).forEach((id: string) => id && s.add(String(id)));
    (eva?.blockedByMeIds || []).forEach((id: string) => id && s.add(String(id)));
    (eva?.blockedMeIds || []).forEach((id: string) => id && s.add(String(id)));
    return s;
  }, [eva?.blockedUsers, eva?.blockedByMeIds, eva?.blockedMeIds]);

  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [likedCommentIds, setLikedCommentIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(`eva_liked_comments_${currentUser?.id || 'guest'}`);
      return new Set(saved ? JSON.parse(saved) : []);
    } catch {
      return new Set();
    }
  });

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const commentsEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const userProfileCacheRef = useRef<Record<string, { username: string; avatar: string }>>({});
  const dragStartYRef = useRef<number | null>(null);
  const dragLastTimeRef = useRef<number>(0);
  const dragVelocityRef = useRef<number>(0);
  const isDraggingSheetRef = useRef<boolean>(false);

  const closeImmediately = useCallback(() => {
    setDragOffsetY(0);
    onClose?.();
    if (!propIsOpen && contextCloseModal) {
      contextCloseModal(null);
    } else if (contextPost && contextCloseModal) {
      contextCloseModal(null);
    }
  }, [onClose, propIsOpen, contextCloseModal, contextPost]);

  const animateDismiss = useCallback(() => {
    closeImmediately();
  }, [closeImmediately]);

  // Reset drag offset whenever sheet toggles
  useEffect(() => {
    setDragOffsetY(0);
  }, [isModalOpen]);

  // Hardware / browser back support for Posts modal (ReelPlayer manages its own back handler)
  useEffect(() => {
    if (!isModalOpen || !registerBackHandler || isReelTarget) return;
    return registerBackHandler(() => {
      animateDismiss();
      return true;
    });
  }, [isModalOpen, registerBackHandler, isReelTarget, animateDismiss]);

  // Keep local liked comments synced with user id
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`eva_liked_comments_${currentUser?.id || 'guest'}`);
      setLikedCommentIds(new Set(saved ? JSON.parse(saved) : []));
    } catch {
      setLikedCommentIds(new Set());
    }
  }, [currentUser?.id]);

  const mapRawComment = useCallback(
    (row: any): CommentItem => {
      const joinedUser = Array.isArray(row.user) ? row.user[0] : row.user;
      const uid = String(row.user_id || row.author_id || row.creator_id || joinedUser?.id || '').trim();
      const cachedLocal = userProfileCacheRef.current[uid];
      const matchedProfile =
        (uid ? contextProfilesMap?.[uid] || getCachedProfile(uid) : null) ||
        (uid ? contextUsers.find((u: any) => String(u?.id || '').trim() === uid) : null) ||
        (cachedLocal ? { username: cachedLocal.username, avatar_url: cachedLocal.avatar } : null);

      const resolved = resolveRealAuthorName({
        item: row,
        profile: matchedProfile,
        currentUser,
        sessionUser: contextSession?.user,
      });

      return {
        id: String(row.id),
        reel_id: String(row.reel_id || row.target_id || targetId || ''),
        target_id: String(row.reel_id || row.target_id || targetId || ''),
        user_id: uid,
        username: resolved.displayName,
        user_avatar: resolved.avatar,
        content: row.content || row.comment_text || '',
        likes_count: typeof row.likes_count === 'number' ? row.likes_count : 0,
        created_at: row.created_at || new Date().toISOString(),
      };
    },
    [currentUser, contextSession?.user, contextProfilesMap, contextUsers, targetId]
  );

  const enrichCommentsUserMetadata = useCallback(
    async (items: CommentItem[]) => {
      const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!supabase || items.length === 0) return items;

      const mySessionId = String(contextSession?.user?.id || currentUser?.id || '').trim().toLowerCase();

      const missingUserIds = Array.from(
        new Set(
          items
            .filter((c) => {
              if (!c.user_id) return false;
              if (mySessionId && c.user_id.toLowerCase() === mySessionId) return false;
              const globalCached = contextProfilesMap?.[c.user_id] || getCachedProfile(c.user_id);
              if (globalCached && !isDummyUsername(globalCached.username || (globalCached as any).display_name)) {
                userProfileCacheRef.current[c.user_id] = {
                  username: pickAuthenticName((globalCached as any).display_name, globalCached.username) || 'مستخدم',
                  avatar: globalCached.avatar_url || globalCached.avatar || '',
                };
                return false;
              }
              return (
                (isDummyUsername(c.username) || !c.user_avatar) &&
                !userProfileCacheRef.current[c.user_id]
              );
            })
            .map((c) => c.user_id)
        )
      );

      if (missingUserIds.length > 0) {
        try {
          const uuidMissingIds = missingUserIds.filter((id) => isValidUuid(id));
          const [profilesRes, evaUsersRes] = await Promise.allSettled([
            uuidMissingIds.length > 0
              ? supabase
                  .from('profiles')
                  .select('id, username, avatar_url')
                  .in('id', uuidMissingIds)
              : Promise.resolve({ data: null, error: null }),
            supabase
              .from('eva_users')
              .select('id, username, handle, avatar_url, avatar, level, xp')
              .in('id', missingUserIds),
          ]);

          const mergeRow = (u: any) => {
            if (!u?.id) return;
            const uid = String(u.id);
            const prev = userProfileCacheRef.current[uid];
            const uname =
              pickAuthenticName(u.display_name, u.full_name, u.username, u.handle, prev?.username) || '';
            const uavatar = u.avatar_url || u.avatar || prev?.avatar || '';
            if (uname || uavatar) {
              userProfileCacheRef.current[uid] = {
                username: uname || prev?.username || 'مستخدم',
                avatar: uavatar,
              };
              setCachedProfile({
                id: uid,
                username: uname || prev?.username || 'مستخدم',
                avatar: uavatar,
                avatar_url: uavatar,
                level: u.level,
                points: u.xp,
                xp: u.xp,
              });
            }
          };

          if (profilesRes.status === 'fulfilled' && Array.isArray(profilesRes.value.data)) {
            profilesRes.value.data.forEach(mergeRow);
          }
          if (evaUsersRes.status === 'fulfilled' && Array.isArray(evaUsersRes.value.data)) {
            evaUsersRes.value.data.forEach(mergeRow);
          }
        } catch {}
      }

      return items.map((item) => {
        const cached = userProfileCacheRef.current[item.user_id];
        const resolved = resolveRealAuthorName({
          item,
          profile: cached
            ? { username: cached.username, display_name: cached.username, avatar_url: cached.avatar }
            : contextProfilesMap?.[item.user_id],
          currentUser,
          sessionUser: contextSession?.user,
        });
        return {
          ...item,
          username: resolved.displayName,
          user_avatar: item.user_avatar || resolved.avatar || '',
        };
      });
    },
    [supabaseConfig, contextProfilesMap, currentUser, contextSession?.user]
  );

  // Fetch + subscribe to real-time Supabase comments for BOTH Posts and Reels
  useEffect(() => {
    if (!isModalOpen || !targetId) return;
    let isMounted = true;
    setLoading(true);

    const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    const fetchCommentsFromSupabase = async () => {
      try {
        const { data, error } = await supabase
          .from('eva_comments')
          .select('*')
          .eq('reel_id', targetId)
          .order('created_at', { ascending: true })
          .limit(100);

        if (!error && data && isMounted) {
          const initialMapped = data
            .map(mapRawComment)
            .filter((c) => !blockedSet.has(String(c.user_id)));
          setComments(initialMapped);
          onCommentAdded?.(initialMapped.length);
          window.dispatchEvent(
            new CustomEvent('eva_comments_count_updated', {
              detail: { targetId, count: initialMapped.length },
            })
          );
          setLoading(false);

          const enriched = await enrichCommentsUserMetadata(initialMapped);
          if (isMounted) {
            setComments(enriched);
          }
        } else if (isMounted) {
          setLoading(false);
        }
      } catch (err) {
        console.warn('Error fetching eva_comments:', err);
        if (isMounted) setLoading(false);
      }
    };

    void fetchCommentsFromSupabase();

    const channel = supabase
      .channel(`eva_comments_unified_${targetId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'eva_comments',
          filter: `reel_id=eq.${targetId}`,
        },
        async (payload) => {
          if (!payload.new || !isMounted) return;
          const incoming = mapRawComment(payload.new);
          if (blockedSet.has(String(incoming.user_id))) return;
          const [enrichedIncoming] = await enrichCommentsUserMetadata([incoming]);

          if (!isMounted) return;
          setComments((prev) => {
            if (prev.some((c) => String(c.id) === String(enrichedIncoming.id))) {
              return prev;
            }
            const optimisticIdx = prev.findIndex(
              (c) =>
                String(c.id).startsWith('temp_') &&
                String(c.user_id) === String(enrichedIncoming.user_id) &&
                c.content === enrichedIncoming.content
            );
            if (optimisticIdx !== -1) {
              const next = [...prev];
              next[optimisticIdx] = enrichedIncoming;
              return next;
            }
            const updated = [...prev, enrichedIncoming];
            onCommentAdded?.(updated.length);
            window.dispatchEvent(
              new CustomEvent('eva_comments_count_updated', {
                detail: { targetId, count: updated.length },
              })
            );
            return updated;
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'eva_comments',
          filter: `reel_id=eq.${targetId}`,
        },
        (payload) => {
          const deletedId = payload.old?.id;
          if (!deletedId || !isMounted) return;
          setComments((prev) => {
            const updated = prev.filter((c) => String(c.id) !== String(deletedId));
            onCommentAdded?.(updated.length);
            window.dispatchEvent(
              new CustomEvent('eva_comments_count_updated', {
                detail: { targetId, count: updated.length },
              })
            );
            return updated;
          });
        }
      )
      .subscribe();

    return () => {
      isMounted = false;
      void supabase.removeChannel(channel);
    };
  }, [isModalOpen, targetId, supabaseConfig, mapRawComment, enrichCommentsUserMetadata, onCommentAdded, blockedSet]);

  // VisualViewport adjustment so mobile keyboard never pushes input off screen
  useEffect(() => {
    if (!isModalOpen) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      if (window.innerHeight - vv.height > 140) {
        window.setTimeout(() => {
          commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, 60);
      }
    };
    vv.addEventListener('resize', onResize, { passive: true });
    return () => vv.removeEventListener('resize', onResize);
  }, [isModalOpen]);

  // Swipe-to-dismiss handlers (for handle & top of scroll area)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (!isModalOpen) return;
    const touch = e.touches[0];
    const target = e.target as Node;
    const insideScroll = scrollContainerRef.current?.contains(target);
    const atTopOfScroll = (scrollContainerRef.current?.scrollTop || 0) <= 2;

    if (insideScroll && !atTopOfScroll) {
      isDraggingSheetRef.current = false;
      dragStartYRef.current = null;
      return;
    }

    dragStartYRef.current = touch.clientY;
    dragLastTimeRef.current = performance.now();
    dragVelocityRef.current = 0;
    isDraggingSheetRef.current = true;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDraggingSheetRef.current || dragStartYRef.current === null) return;
    const touch = e.touches[0];
    const deltaY = touch.clientY - dragStartYRef.current;

    if (deltaY <= 0) {
      setDragOffsetY(0);
      return;
    }

    const now = performance.now();
    const dt = now - dragLastTimeRef.current;
    if (dt > 0) {
      dragVelocityRef.current = (deltaY - dragOffsetY) / dt;
    }
    dragLastTimeRef.current = now;
    setDragOffsetY(deltaY);
  };

  const handleTouchEnd = () => {
    if (!isDraggingSheetRef.current) return;
    isDraggingSheetRef.current = false;
    dragStartYRef.current = null;

    if (dragOffsetY > 95 || dragVelocityRef.current > 0.65) {
      animateDismiss();
    } else {
      setDragOffsetY(0);
    }
  };

  const handleOpenCommenterProfile = (e: React.MouseEvent, comment: CommentItem) => {
    e.stopPropagation();
    const targetId = String(comment.user_id || '').trim();
    if (!targetId || targetId === 'undefined' || targetId === 'null') return;
    const mySessionId = String(contextSession?.user?.id || currentUser?.id || '').trim().toLowerCase();
    closeImmediately();
    if (mySessionId && targetId.toLowerCase() === mySessionId && contextSetActiveTab) {
      contextSetActiveTab('profile');
      return;
    }
    onNavigateProfile?.(targetId);
  };

  const handleReplyToComment = (comment: CommentItem) => {
    const cleanName = getCleanDisplayName(comment.username);
    const prefix = `@${cleanName} `;
    setInputText((prev) => (prev.startsWith(prefix) ? prev : `${prefix}${prev}`));
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleSendComment = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSubmitting) return;

    if (!currentUser?.id) {
      closeImmediately();
      contextRequireAuth?.('سجّل دخولك للتعليق على المنشورات');
      return;
    }

    const commentText = sanitizeTextInput(inputText, TEXT_LIMITS.comment);
    const resolvedTargetId =
      targetId || activeItem?.id || activeItem?.reel_id || activeItem?.post_id;
    if (!resolvedTargetId || !commentText) return;

    await withActionLock(`send_comment:${resolvedTargetId}`, async () => {
    setIsSubmitting(true);

    try {
      const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!supabase) {
        throw new Error('تعذر الاتصال بالخادم');
      }

      const insertPayload: Record<string, any> = {
        reel_id: String(resolvedTargetId),
        user_id: String(currentUser.id),
        content: commentText,
      };

      let { error } = await supabase.from('eva_comments').insert(insertPayload);

      const fallbackValues: Record<string, any> = {
        id:
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `cmt_${Date.now()}`,
        reel_id: String(resolvedTargetId),
        post_id: String(resolvedTargetId),
        video_id: String(resolvedTargetId),
        target_id: String(resolvedTargetId),
        user_id: String(currentUser.id),
        author_id: String(currentUser.id),
        username: currentUser.username || 'عضو вιѕнσ',
        user_name: currentUser.username || 'عضو вιѕнσ',
        author_name: currentUser.username || 'عضو вιѕнσ',
        user_avatar:
          currentUser.avatarUrl ||
          currentUser.avatar_url ||
          (currentUser as any)?.avatar ||
          '',
        author_avatar:
          currentUser.avatarUrl ||
          currentUser.avatar_url ||
          (currentUser as any)?.avatar ||
          '',
        content: commentText,
        comment_text: commentText,
        text: commentText,
      };

      let retryAttempt = 0;
      while (error && retryAttempt < 5) {
        retryAttempt++;
        const notNullMatch =
          error.message?.match(
            /column "([^"]+)" of relation "eva_comments" violates not-null constraint/i
          ) || error.message?.match(/column "([^"]+)" violates not-null constraint/i);
        const missingColMatch = error.message?.match(/Could not find the '([^']+)' column/i);

        if (notNullMatch && notNullMatch[1]) {
          const col = notNullMatch[1];
          if (col in fallbackValues && insertPayload[col] === undefined) {
            insertPayload[col] = fallbackValues[col];
            const retryRes = await supabase.from('eva_comments').insert(insertPayload);
            error = retryRes.error;
            continue;
          }
        } else if (missingColMatch && missingColMatch[1]) {
          const badCol = missingColMatch[1];
          delete insertPayload[badCol];
          if (badCol === 'reel_id' && !insertPayload.post_id) {
            insertPayload.post_id = String(resolvedTargetId);
          }
          const retryRes = await supabase.from('eva_comments').insert(insertPayload);
          error = retryRes.error;
          continue;
        }
        break;
      }

      if (error) {
        contextShowToast?.(error.message || 'حدث خطأ أثناء إرسال التعليق', error.message, 'error');
        return;
      }

      setInputText('');

      const optimisticComment: CommentItem = {
        id: `temp_${Date.now()}`,
        reel_id: String(resolvedTargetId),
        target_id: String(resolvedTargetId),
        user_id: String(currentUser.id),
        username: currentUser.username || 'عضو вιѕнσ',
        user_avatar:
          currentUser.avatarUrl ||
          currentUser.avatar_url ||
          (currentUser as any)?.avatar ||
          '',
        content: commentText,
        likes_count: 0,
        created_at: new Date().toISOString(),
      };

      setComments((prev) => {
        const updated = [...prev, optimisticComment];
        onCommentAdded?.(updated.length);
        window.dispatchEvent(
          new CustomEvent('eva_comments_count_updated', {
            detail: { targetId: resolvedTargetId, count: updated.length },
          })
        );
        return updated;
      });

      window.setTimeout(() => {
        commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 60);

      // Best-effort notification to content owner
      let recipientId = ownerId ? String(ownerId) : '';
      if (!recipientId && resolvedTargetId) {
        try {
          const table = isReelTarget ? 'eva_reels' : 'eva_posts';
          const { data: row } = await supabase
            .from(table)
            .select('user_id, author_id')
            .eq('id', resolvedTargetId)
            .maybeSingle();
          recipientId = String(row?.user_id || row?.author_id || '');
        } catch {}
      }

      if (recipientId && String(currentUser.id) !== recipientId) {
        const notifPayload: Record<string, any> = {
          recipient_id: recipientId,
          actor_id: currentUser.id,
          type: 'comment',
          is_read: false,
        };
        if (isReelTarget) {
          notifPayload.reel_id = resolvedTargetId;
        } else {
          notifPayload.post_id = resolvedTargetId;
        }
        void Promise.resolve(supabase.from('eva_notifications').insert(notifPayload)).catch(
          () => {}
        );
      }
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      contextShowToast?.(errMsg, errMsg, 'error');
    } finally {
      setIsSubmitting(false);
    }
    });
  };

  const handleDeleteComment = async (commentId: string) => {
    const targetComment = comments.find((c) => String(c.id) === String(commentId));
    if (!targetComment || !canModifyContent(currentUser, targetComment.user_id)) return;

    await withActionLock(`del_comment:${commentId}`, async () => {
      const previousComments = comments;
      const filtered = comments.filter((c) => String(c.id) !== String(commentId));
      setComments(filtered);
      onCommentAdded?.(filtered.length);
      window.dispatchEvent(
        new CustomEvent('eva_comments_count_updated', {
          detail: { targetId, count: filtered.length },
        })
      );

      try {
        const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
        if (supabase) {
          const { error } = await supabase.from('eva_comments').delete().eq('id', commentId);
          if (error) throw error;
        }
      } catch {
        setComments(previousComments);
        onCommentAdded?.(previousComments.length);
        window.dispatchEvent(
          new CustomEvent('eva_comments_count_updated', {
            detail: { targetId, count: previousComments.length },
          })
        );
      }
    });
  };

  const handleToggleLikeComment = async (comment: CommentItem) => {
    await withActionLock(`like_comment:${comment.id}`, async () => {
      const isLiked = likedCommentIds.has(comment.id);
      const updatedSet = new Set(likedCommentIds);
      const currentLikes = comment.likes_count || 0;
      const nextCount = isLiked ? Math.max(0, currentLikes - 1) : currentLikes + 1;

      if (isLiked) {
        updatedSet.delete(comment.id);
      } else {
        updatedSet.add(comment.id);
      }

      setLikedCommentIds(updatedSet);
      try {
        localStorage.setItem(
          `eva_liked_comments_${currentUser?.id || 'guest'}`,
          JSON.stringify(Array.from(updatedSet))
        );
      } catch {}

      setComments((prev) =>
        prev.map((c) => (c.id === comment.id ? { ...c, likes_count: nextCount } : c))
      );

      try {
        const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
        if (supabase && !String(comment.id).startsWith('temp_')) {
          await supabase
            .from('eva_comments')
            .update({ likes_count: nextCount })
            .eq('id', comment.id);
        }
      } catch {}
    });
  };

  const myAvatarSrc = getAvatarOrDefault(
    sanitizeAvatarUrl(
      currentUser?.avatarUrl || currentUser?.avatar_url || (currentUser as any)?.avatar
    ),
    currentUser?.username || 'Me'
  );

  return (
    <AnimatedSheet
      isOpen={Boolean(isModalOpen && activeItemRaw)}
      onClose={animateDismiss}
      zIndexClass="z-[120]"
      ariaLabel="التعليقات"
      lockBodyScroll
      backdropClassName="bg-black/60 backdrop-blur-[2px]"
      dragOffsetY={dragOffsetY}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      panelClassName="w-full max-w-xl mx-auto max-h-[76dvh] min-h-[48dvh] rounded-t-[28px] flex flex-col overflow-hidden shadow-[0_-12px_40px_rgba(0,0,0,0.6)] bg-white border-t border-zinc-200 dark:bg-[#0B0B0F]/98 dark:backdrop-blur-2xl dark:border-white/[0.08]"
    >
        {/* 2. Clean Minimal Header */}
        <div className="shrink-0">
          <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-white/15 mx-auto mt-2.5 mb-2" />
          <div className="px-5 pb-3 border-b border-zinc-200/80 dark:border-white/[0.06] flex items-center justify-between">
            <div className="w-8" aria-hidden="true" />

            <div className="flex items-center gap-2">
              <h3 className="text-[15.5px] font-bold text-[#09090B] dark:text-white">
                التعليقات
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-400 text-[12px] font-bold tabular-nums">
                {comments.length}
              </span>
            </div>

            <button
              type="button"
              onClick={animateDismiss}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-white/[0.12] flex items-center justify-center active:scale-90 transition-all cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3. Airy, Modern Comment Rows */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto px-4 py-3 space-y-4 overscroll-y-contain no-scrollbar"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {loading && comments.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2.5">
              <Loader2 className="w-6 h-6 animate-spin text-fuchsia-500" />
              <span className="text-[12px] text-zinc-500 dark:text-zinc-400">
                جاري تحميل التعليقات...
              </span>
            </div>
          ) : comments.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center text-center gap-2.5">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#7C3AED]/15 via-[#C026D3]/15 to-[#F472B6]/15 border border-fuchsia-500/25 shadow-[0_0_24px_rgba(192,38,211,0.18)] flex items-center justify-center text-fuchsia-600 dark:text-fuchsia-400">
                <MessageCircle className="w-6 h-6" />
              </div>
              <p className="text-[14.5px] font-bold text-[#09090B] dark:text-white mt-0.5">
                لا توجد تعليقات بعد
              </p>
              <span className="text-[12.5px] text-zinc-500 dark:text-zinc-400">
                كن أول من يترك تعليقاً
              </span>
            </div>
          ) : (
            comments.map((comment) => {
              const canDelete = canModifyContent(currentUser, comment.user_id);
              const isLiked = likedCommentIds.has(comment.id);
              const displayName = getCleanDisplayName(comment.username);
              const avatarSrc = getAvatarOrDefault(
                sanitizeAvatarUrl(comment.user_avatar),
                displayName
              );

              return (
                <div key={comment.id} className="flex items-start gap-3">
                  {/* Avatar (Right in RTL) */}
                  <button
                    type="button"
                    onClick={(e) => handleOpenCommenterProfile(e, comment)}
                    aria-label={`عرض ملف ${displayName}`}
                    className="relative z-20 shrink-0 rounded-full cursor-pointer pointer-events-auto active:scale-95 hover:ring-2 hover:ring-fuchsia-400/50 transition-all"
                  >
                    <img
                      src={avatarSrc}
                      alt={displayName}
                      loading="lazy"
                      className="w-9 h-9 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/10 bg-zinc-200 dark:bg-zinc-900"
                    />
                  </button>

                  {/* Content (Center) */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => handleOpenCommenterProfile(e, comment)}
                        className="relative z-20 text-[13px] font-bold text-[#09090B] dark:text-white cursor-pointer pointer-events-auto hover:text-fuchsia-600 dark:hover:text-fuchsia-400 active:scale-[0.98] transition-all truncate text-start"
                      >
                        {displayName}
                      </button>
                      {(() => {
                        const commenterId = String(comment.user_id || '').trim();
                        const commenterProfile =
                          (commenterId ? contextProfilesMap?.[commenterId] : null) ||
                          (commenterId
                            ? contextUsers.find((u: any) => String(u?.id || '').trim() === commenterId)
                            : null);
                        const isSelfComment = Boolean(
                          currentUser?.id && commenterId && String(currentUser.id) === commenterId
                        );
                        const isFounderCommenter =
                          isFounderAccount(comment) ||
                          isFounderAccount(commenterProfile) ||
                          (isSelfComment && isFounderAccount(currentUser));
                        return isFounderCommenter ? <FounderBadge size="sm" /> : null;
                      })()}
                      <span className="text-[11px] text-zinc-500 shrink-0">
                        {getRelativeTime(comment.created_at)}
                      </span>
                    </div>

                    <p className="text-[14px] leading-relaxed mt-0.5 break-words text-[#09090B] dark:text-zinc-100 select-text">
                      {comment.content}
                    </p>

                    <div className="mt-1.5 flex items-center gap-4 text-[11.5px] font-medium text-zinc-500">
                      <button
                        type="button"
                        onClick={() => handleReplyToComment(comment)}
                        className="hover:text-[#09090B] dark:hover:text-zinc-300 active:scale-95 transition-all cursor-pointer"
                      >
                        رد
                      </button>

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteComment(comment.id)}
                          className="inline-flex items-center gap-1 hover:text-rose-500 dark:hover:text-rose-400 active:scale-95 transition-all cursor-pointer"
                          title="حذف التعليق"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>حذف</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Like Heart (Left in RTL) */}
                  <button
                    type="button"
                    onClick={() => handleToggleLikeComment(comment)}
                    aria-label={isLiked ? 'إلغاء الإعجاب بالتعليق' : 'إعجاب بالتعليق'}
                    className="pt-2 text-zinc-400 dark:text-zinc-500 hover:text-fuchsia-400 active:scale-125 transition-all flex flex-col items-center gap-0.5 shrink-0 cursor-pointer"
                  >
                    <Heart
                      className={`w-4 h-4 transition-all ${
                        isLiked
                          ? 'fill-[#F472B6] text-[#F472B6] drop-shadow-[0_0_6px_rgba(244,114,182,0.55)]'
                          : ''
                      }`}
                    />
                    {(comment.likes_count || 0) > 0 && (
                      <span className="text-[10px] font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">
                        {comment.likes_count}
                      </span>
                    )}
                  </button>
                </div>
              );
            })
          )}
          <div ref={commentsEndRef} />
        </div>

        {/* 4. Quick Emoji Strip + Floating Glass Input Footer (Zero Bottom Nav Overlap) */}
        <div className="shrink-0 px-3.5 pt-2 pb-[max(14px,env(safe-area-inset-bottom))] border-t border-zinc-200/80 dark:border-white/[0.06] bg-white dark:bg-[#0B0B0F]">
          {/* Quick Emoji Bar */}
          <div className="flex items-center justify-around pb-2.5 text-[20px]">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  setInputText((prev) => `${prev}${emoji}`);
                  inputRef.current?.focus();
                }}
                className="p-1 active:scale-125 hover:scale-110 transition-transform cursor-pointer leading-none"
              >
                {emoji}
              </button>
            ))}
          </div>

          {/* Modern Input Capsule */}
          <form onSubmit={handleSendComment} className="flex items-center gap-2.5">
            <img
              src={myAvatarSrc}
              alt={currentUser?.username || 'أنا'}
              className="w-8 h-8 rounded-full object-cover shrink-0 ring-1 ring-black/10 dark:ring-white/10 bg-zinc-200 dark:bg-zinc-900"
            />

            <div className="flex-1 h-11 px-4 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] border border-zinc-200 dark:border-white/[0.08] focus-within:border-purple-500/50 dark:focus-within:border-fuchsia-500/50 flex items-center gap-2 transition-colors">
              <input
                ref={inputRef}
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="أضف تعليقاً..."
                className="flex-1 min-w-0 bg-transparent text-[14px] text-[#09090B] dark:text-white outline-none placeholder-zinc-500 text-right"
              />

              <button
                type="submit"
                disabled={!inputText.trim() || isSubmitting}
                className="h-8 px-3.5 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[12.5px] font-bold shadow-[0_0_12px_rgba(192,38,211,0.4)] active:scale-90 transition-all disabled:opacity-35 shrink-0 cursor-pointer flex items-center justify-center"
              >
                {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'نشر'}
              </button>
            </div>
          </form>
        </div>
    </AnimatedSheet>
  );
};

export default CommentsModal;
