import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AnimatedModal } from './MotionPrimitives';
import {
  ArrowRight,
  Search,
  Check,
  UserPlus,
  Bell,
  BellOff,
  Shield,
  Camera,
  Pencil,
  Trash2,
  LogOut,
  Loader2,
  Users,
  UserMinus,
  X,
} from 'lucide-react';
import { useEva } from '../context/EvaContext';
import { getSupabaseClient, isValidUuid, supabase as defaultSupabase } from '../lib/supabase';
import { DEFAULT_USER_AVATAR_SVG, normalizeUser } from '../lib/normalize';
import { getUserDisplayName, sanitizeSearchQuery } from '../lib/usernameUtils';
import { uploadImageToCloudinary, stripBase64Url } from '../services/cloudinaryService';
import { moderateMediaBeforeUpload } from '../lib/mediaModeration';
import { LevelBadge } from './LevelBadge';
import {
  loadSavedGroupChats,
  saveGroupChatRecord,
  removeGroupChatRecord,
  emitGroupSystemEvent,
  MAX_GROUP_MEMBERS,
  MAX_GROUP_MEMBERS_WARNING,
  isMaxGroupMembersError,
} from './CreateGroupModal';

export interface GroupParticipantItem {
  id: string;
  user_id: string;
  name: string;
  avatar: string;
  is_admin: boolean;
  level?: number;
  xp?: number;
  points?: number;
}

export interface GroupSettingsChatData {
  id: string;
  group_name: string;
  avatar_url?: string;
  is_frozen: boolean;
  created_by?: string;
}

interface GroupSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  chatData: GroupSettingsChatData;
  participants: GroupParticipantItem[];
  onParticipantsChange: (nextParticipants: GroupParticipantItem[]) => void;
  onChatDataChange: (patch: Partial<GroupSettingsChatData>) => void;
  onLeftGroup: () => void;
  initialOpenAddMembers?: boolean;
}

const DEFAULT_AVATAR = DEFAULT_USER_AVATAR_SVG;

export const GroupSettingsModal: React.FC<GroupSettingsModalProps> = ({
  isOpen,
  onClose,
  chatData,
  participants,
  onParticipantsChange,
  onChatDataChange,
  onLeftGroup,
  initialOpenAddMembers = false,
}) => {
  const {
    currentUser,
    users,
    setUsers,
    toggleMuteUser,
    isUserMuted,
    openUserProfile,
    showToast,
    supabaseConfig,
    isUserOnline,
    registerBackHandler,
  } = useEva();

  const [isAddFriendOpen, setIsAddFriendOpen] = useState(initialOpenAddMembers);
  const [addSearchQuery, setAddSearchQuery] = useState('');
  const [remoteCandidates, setRemoteCandidates] = useState<any[]>([]);
  const [isSearchingRemote, setIsSearchingRemote] = useState(false);
  const [selectedToAddIds, setSelectedToAddIds] = useState<Set<string>>(new Set());
  const [isAddingMembers, setIsAddingMembers] = useState(false);
  const [limitReachedWarning, setLimitReachedWarning] = useState(false);
  const [isUpdatingFreeze, setIsUpdatingFreeze] = useState(false);

  // Inline group name & avatar editing (admins only)
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftGroupName, setDraftGroupName] = useState(chatData.group_name);
  const [isSavingName, setIsSavingName] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  // Confirmation prompt for Delete Group (creator only)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeletingGroup, setIsDeletingGroup] = useState(false);

  useEffect(() => {
    setDraftGroupName(chatData.group_name);
  }, [chatData.group_name]);

  useEffect(() => {
    if (isOpen && initialOpenAddMembers) {
      setIsAddFriendOpen(true);
    }
    if (!isOpen) {
      setIsEditingName(false);
      setConfirmDeleteOpen(false);
    }
  }, [isOpen, initialOpenAddMembers]);

  useEffect(() => {
    if (!isOpen || !registerBackHandler) return;
    return registerBackHandler(() => {
      onClose();
      return true;
    });
  }, [isOpen, registerBackHandler, onClose]);

  // Live Supabase search when adding members
  useEffect(() => {
    if (!isOpen || !isAddFriendOpen) return;
    const cleanQ = sanitizeSearchQuery(addSearchQuery).trim();
    if (!cleanQ) {
      setRemoteCandidates([]);
      setIsSearchingRemote(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!client) return;
      setIsSearchingRemote(true);
      try {
        const pattern = `%${cleanQ}%`;
        const [evaRes, profRes] = await Promise.allSettled([
          client
            .from('eva_users')
            .select('id, username, handle, avatar, avatar_url, level, xp')
            .or(`username.ilike.${pattern},handle.ilike.${pattern}`)
            .limit(20),
          client
            .from('profiles')
            .select('id, username, avatar_url')
            .ilike('username', pattern)
            .limit(20),
        ]);
        if (cancelled) return;

        const map = new Map<string, any>();
        if (profRes.status === 'fulfilled' && Array.isArray(profRes.value.data)) {
          profRes.value.data.forEach((p: any) => {
            if (p?.id) map.set(String(p.id), p);
          });
        }
        if (evaRes.status === 'fulfilled' && Array.isArray(evaRes.value.data)) {
          evaRes.value.data.forEach((u: any) => {
            if (u?.id) map.set(String(u.id), { ...(map.get(String(u.id)) || {}), ...u });
          });
        }

        const normalized = Array.from(map.values()).map((u: any) =>
          normalizeUser({
            ...u,
            avatar: stripBase64Url(u.avatar || u.avatar_url || '') || undefined,
          })
        );
        setRemoteCandidates(normalized);
        if (normalized.length > 0) {
          setUsers((prev) => {
            const existing = new Map(prev.map((p) => [String(p.id), p]));
            normalized.forEach((nu) => {
              const old = existing.get(String(nu.id));
              existing.set(String(nu.id), old ? { ...old, ...nu } : nu);
            });
            return Array.from(existing.values());
          });
        }
      } catch {
      } finally {
        if (!cancelled) setIsSearchingRemote(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, isAddFriendOpen, addSearchQuery, supabaseConfig, setUsers]);

  const nonMembers = useMemo(() => {
    const map = new Map<string, any>();
    [...users, ...remoteCandidates].forEach((u) => {
      if (
        u?.id &&
        !(u as any).isGroup &&
        String(u.id) !== String(currentUser?.id) &&
        !participants.some((p) => String(p.user_id) === String(u.id))
      ) {
        map.set(String(u.id), u);
      }
    });
    const list = Array.from(map.values());
    if (!addSearchQuery.trim()) return list;
    const q = sanitizeSearchQuery(addSearchQuery).toLowerCase();
    return list.filter(
      (u) =>
        getUserDisplayName(u).toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.handle && u.handle.toLowerCase().includes(q))
    );
  }, [users, remoteCandidates, currentUser?.id, participants, addSearchQuery]);


  const myIdStr = String(currentUser?.id || '');
  const creatorIdStr = String(chatData.created_by || '');
  const isCreator = Boolean(creatorIdStr && creatorIdStr === myIdStr);
  const isAdmin = Boolean(
    participants.find((p) => String(p.user_id) === myIdStr)?.is_admin || isCreator
  );
  const isFrozen = Boolean(chatData.is_frozen);
  const isMuted = isUserMuted(chatData.id);

  const projectedMemberCount = participants.length + selectedToAddIds.size;
  const isAtMaxCapacity = projectedMemberCount >= MAX_GROUP_MEMBERS;

  const syncLocalGroupStorage = (
    nextParts: GroupParticipantItem[],
    nextFrozen: boolean,
    nextName = chatData.group_name,
    nextAvatar = chatData.avatar_url
  ) => {
    const existing = loadSavedGroupChats(currentUser?.id).find(
      (g) => String(g.id) === String(chatData.id)
    );
    saveGroupChatRecord(
      {
        id: String(chatData.id),
        type: 'group',
        group_name: nextName,
        ...(nextAvatar ? { avatar_url: nextAvatar } : {}),
        created_by: chatData.created_by || existing?.created_by || myIdStr,
        created_at: existing?.created_at || new Date().toISOString(),
        joined_at: existing?.joined_at || existing?.created_at || new Date().toISOString(),
        participants: nextParts.map((p) => String(p.user_id)),
        admin_ids: nextParts.filter((p) => p.is_admin).map((p) => String(p.user_id)),
        is_frozen: nextFrozen,
      },
      currentUser?.id
    );
  };

  const handleGroupAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/') || !isAdmin) return;

    setIsUploadingAvatar(true);
    try {
      const modResult = await moderateMediaBeforeUpload(file, 'avatar');
      if (modResult.decision !== 'approve') {
        showToast(
          modResult.reason_ar || 'تم رفض الصورة لأنها تخالف سياسة المحتوى',
          undefined,
          'error'
        );
        setIsUploadingAvatar(false);
        return;
      }

      const cloudUrl = await uploadImageToCloudinary(file);
      if (!cloudUrl) throw new Error('تعذر رفع الصورة');

      onChatDataChange({ avatar_url: cloudUrl });
      syncLocalGroupStorage(participants, isFrozen, chatData.group_name, cloudUrl);

      const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (supabase) {
        try {
          const { error } = await supabase
            .from('conversations')
            .update({ avatar_url: cloudUrl })
            .eq('id', chatData.id);
          if (error) {
            await supabase.from('chats').update({ avatar_url: cloudUrl }).eq('id', chatData.id);
          }
        } catch {}

        try {
          void supabase.channel(`group_state:${chatData.id}`).send({
            type: 'broadcast',
            event: 'group_meta_change',
            payload: { chatId: chatData.id, avatar_url: cloudUrl },
          });
        } catch {}
      }

      showToast('تم تحديث صورة المجموعة', undefined, 'success');
    } catch (err: any) {
      showToast('تعذر تحديث صورة المجموعة', err?.message, 'error');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleSaveGroupName = async () => {
    if (!isAdmin || isSavingName) return;
    const trimmed = draftGroupName.trim();
    if (!trimmed || trimmed === chatData.group_name) {
      setIsEditingName(false);
      setDraftGroupName(chatData.group_name);
      return;
    }

    setIsSavingName(true);
    onChatDataChange({ group_name: trimmed });
    syncLocalGroupStorage(participants, isFrozen, trimmed, chatData.avatar_url);
    setIsEditingName(false);

    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (supabase) {
      try {
        const { error } = await supabase
          .from('conversations')
          .update({ name: trimmed, group_name: trimmed })
          .eq('id', chatData.id);
        if (error) {
          await supabase
            .from('conversations')
            .update({ name: trimmed })
            .eq('id', chatData.id);
          await supabase
            .from('chats')
            .update({ group_name: trimmed })
            .eq('id', chatData.id);
        }

        void supabase.channel(`group_state:${chatData.id}`).send({
          type: 'broadcast',
          event: 'group_meta_change',
          payload: { chatId: chatData.id, group_name: trimmed },
        });

        if (currentUser?.id) {
          void emitGroupSystemEvent({
            client: supabase,
            groupId: chatData.id,
            senderId: String(currentUser.id),
            eventText: `تم تغيير اسم المجموعة إلى «${trimmed}»`,
          });
        }
      } catch {}
    }

    showToast('تم تحديث اسم المجموعة', undefined, 'success');
    setIsSavingName(false);
  };

  const toggleSelectToAdd = (userId: string) => {
    if (selectedToAddIds.has(userId)) {
      setSelectedToAddIds((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
      setLimitReachedWarning(false);
      return;
    }

    if (participants.length + selectedToAddIds.size >= MAX_GROUP_MEMBERS) {
      setLimitReachedWarning(true);
      showToast(MAX_GROUP_MEMBERS_WARNING, undefined, 'error');
      return;
    }

    setSelectedToAddIds((prev) => {
      const next = new Set(prev);
      next.add(userId);
      return next;
    });
  };

  const addUsersBatchToGroup = async (userIdsToAdd: string[]) => {
    if (userIdsToAdd.length === 0 || isAddingMembers) return;

    const uniqueNewIds = userIdsToAdd.filter(
      (uid) => !participants.some((p) => String(p.user_id) === String(uid))
    );
    if (uniqueNewIds.length === 0) {
      showToast('الأعضاء المختارون موجودون بالفعل في المجموعة', undefined, 'info');
      return;
    }

    if (participants.length + uniqueNewIds.length > MAX_GROUP_MEMBERS) {
      setLimitReachedWarning(true);
      showToast(MAX_GROUP_MEMBERS_WARNING, undefined, 'error');
      return;
    }

    const pool = [...users, ...remoteCandidates];
    const newParticipantItems: GroupParticipantItem[] = uniqueNewIds
      .map((uid) => {
        const targetUser = pool.find((u) => String(u.id) === String(uid));
        if (!targetUser) return null;
        return {
          id: String(targetUser.id),
          user_id: String(targetUser.id),
          name: getUserDisplayName(targetUser, targetUser.username || 'عضو вιѕнσ'),
          avatar:
            targetUser.avatar ||
            (targetUser as any).avatar_url ||
            DEFAULT_AVATAR,
          is_admin: false,
          level: targetUser.level,
          xp: targetUser.xp,
          points: targetUser.points,
        };
      })
      .filter(Boolean) as GroupParticipantItem[];

    if (newParticipantItems.length === 0) return;

    setIsAddingMembers(true);
    const previousParticipants = [...participants];
    const nextParticipants = [...participants, ...newParticipantItems];
    const nowIso = new Date().toISOString();

    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (supabase) {
      try {
        const { error: upErr } = await supabase.from('conversations').upsert(
          [
            {
              id: chatData.id,
              type: 'group',
              name: chatData.group_name,
              group_name: chatData.group_name,
              user_id: chatData.created_by || currentUser?.id,
              created_by: chatData.created_by || currentUser?.id,
              is_frozen: isFrozen,
              ...(chatData.avatar_url ? { avatar_url: chatData.avatar_url } : {}),
            },
          ],
          { onConflict: 'id' }
        );

        if (upErr) {
          const { error: retryUpErr } = await supabase.from('conversations').upsert(
            [
              {
                id: chatData.id,
                type: 'group',
                name: chatData.group_name,
                user_id: chatData.created_by || currentUser?.id,
              },
            ],
            { onConflict: 'id' }
          );
          if (retryUpErr) {
            await supabase.from('conversations').upsert(
              [
                {
                  id: chatData.id,
                  type: 'group',
                  name: chatData.group_name,
                },
              ],
              { onConflict: 'id' }
            );
          }
        }

        const insertRows = newParticipantItems.map((item) => ({
          conversation_id: chatData.id,
          user_id: item.user_id,
          role: 'member',
          joined_at: nowIso,
        }));

        const { error } = await supabase
          .from('conversation_participants')
          .insert(insertRows);

        if (error) {
          if (isMaxGroupMembersError(error)) {
            onParticipantsChange(previousParticipants);
            setLimitReachedWarning(true);
            showToast(MAX_GROUP_MEMBERS_WARNING, undefined, 'error');
            setIsAddingMembers(false);
            return;
          }

          const validChatPartRows = isValidUuid(chatData.id)
            ? newParticipantItems
                .filter((item) => isValidUuid(item.user_id))
                .map((item) => ({
                  chat_id: chatData.id,
                  user_id: item.user_id,
                  is_admin: false,
                }))
            : [];
          if (validChatPartRows.length > 0) {
            await supabase.from('chat_participants').insert(validChatPartRows);
          }
        }

        onParticipantsChange(nextParticipants);
        syncLocalGroupStorage(nextParticipants, isFrozen);
        setSelectedToAddIds(new Set());
        setLimitReachedWarning(false);
        setIsAddFriendOpen(false);

        if (currentUser?.id) {
          const joinedLabel =
            newParticipantItems.length === 1
              ? `انضم ${newParticipantItems[0].name} إلى المجموعة`
              : `انضم ${newParticipantItems.map((p) => p.name).slice(0, 2).join(' و')}${
                  newParticipantItems.length > 2 ? ` و${newParticipantItems.length - 2} آخرون` : ''
                } إلى المجموعة`;
          void emitGroupSystemEvent({
            client: supabase,
            groupId: chatData.id,
            senderId: String(currentUser.id),
            eventText: joinedLabel,
          });
        }

        try {
          void supabase.channel('public:conversation_participants').send({
            type: 'broadcast',
            event: 'group_member_added',
            payload: {
              chat: {
                id: String(chatData.id),
                type: 'group',
                name: chatData.group_name,
                group_name: chatData.group_name,
                ...(chatData.avatar_url ? { avatar_url: chatData.avatar_url } : {}),
                created_by: String(chatData.created_by || currentUser?.id || ''),
                created_at: nowIso,
                participants: nextParticipants.map((p) => String(p.user_id)),
                is_frozen: isFrozen,
              },
              user_ids: newParticipantItems.map((item) => String(item.user_id)),
            },
          });
        } catch {}

        showToast(
          newParticipantItems.length === 1
            ? `تمت إضافة ${newParticipantItems[0].name} إلى المجموعة`
            : `تمت إضافة ${newParticipantItems.length} أعضاء إلى المجموعة بنجاح`,
          undefined,
          'success'
        );
      } catch (err: any) {
        if (isMaxGroupMembersError(err)) {
          onParticipantsChange(previousParticipants);
          setLimitReachedWarning(true);
          showToast(MAX_GROUP_MEMBERS_WARNING, undefined, 'error');
        } else {
          console.warn('Error adding group members to Supabase:', err);
        }
      } finally {
        setIsAddingMembers(false);
      }
    } else {
      onParticipantsChange(nextParticipants);
      syncLocalGroupStorage(nextParticipants, isFrozen);
      setSelectedToAddIds(new Set());
      setIsAddFriendOpen(false);
      setIsAddingMembers(false);
    }
  };

  const toggleMute = async () => {
    await toggleMuteUser(chatData.id);
    showToast(
      isMuted ? 'تم تفعيل إشعارات المجموعة' : 'تم كتم إشعارات المجموعة',
      undefined,
      'info'
    );
  };

  const handleLeaveGroup = async () => {
    if (!currentUser?.id) return;

    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (supabase) {
      const actorName = getUserDisplayName(currentUser, currentUser.username || 'عضو');
      void emitGroupSystemEvent({
        client: supabase,
        groupId: chatData.id,
        senderId: String(currentUser.id),
        eventText: `غادر ${actorName} المجموعة`,
      });

      try {
        const { error } = await supabase
          .from('conversation_participants')
          .delete()
          .match({ conversation_id: chatData.id, user_id: currentUser.id });
        if (error && isValidUuid(chatData.id) && isValidUuid(currentUser.id)) {
          await supabase
            .from('chat_participants')
            .delete()
            .match({ chat_id: chatData.id, user_id: currentUser.id });
        }
      } catch (err) {
        console.warn('Error leaving group in Supabase:', err);
      }
    }

    removeGroupChatRecord(chatData.id, currentUser.id);
    showToast('لقد غادرت المجموعة', undefined, 'info');
    onClose();
    onLeftGroup();
  };

  const handleDeleteGroup = async () => {
    if (!isCreator || isDeletingGroup) return;
    setIsDeletingGroup(true);

    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('conversation_participants').delete().eq('conversation_id', chatData.id);
      } catch {}
      if (isValidUuid(chatData.id)) {
        try {
          await supabase.from('chat_participants').delete().eq('chat_id', chatData.id);
        } catch {}
      }
      try {
        await supabase.from('conversations').delete().eq('id', chatData.id);
      } catch {}
      try {
        await supabase.from('chats').delete().eq('id', chatData.id);
      } catch {}
    }

    removeGroupChatRecord(chatData.id, currentUser?.id);
    showToast('تم حذف المجموعة نهائياً', undefined, 'info');
    setIsDeletingGroup(false);
    setConfirmDeleteOpen(false);
    onClose();
    onLeftGroup();
  };

  const toggleFreezeChat = async () => {
    if (!isAdmin || isUpdatingFreeze) return;
    const nextFrozen = !isFrozen;
    setIsUpdatingFreeze(true);

    onChatDataChange({ is_frozen: nextFrozen });
    syncLocalGroupStorage(participants, nextFrozen);

    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (supabase) {
      try {
        const { error } = await supabase
          .from('conversations')
          .update({ is_frozen: nextFrozen })
          .eq('id', chatData.id);

        if (error) {
          await supabase
            .from('chats')
            .update({ is_frozen: nextFrozen })
            .eq('id', chatData.id);
        }

        void supabase.channel(`group_state:${chatData.id}`).send({
          type: 'broadcast',
          event: 'freeze_change',
          payload: { chatId: chatData.id, is_frozen: nextFrozen },
        });
      } catch (err) {
        console.warn('Error updating group freeze status:', err);
      }
    }

    showToast(
      nextFrozen
        ? 'تم تجميد الرسائل (المشرف فقط يمكنه الإرسال)'
        : 'تم إلغاء تجميد الرسائل للمجموعة',
      undefined,
      'info'
    );
    setIsUpdatingFreeze(false);
  };

  const promoteMemberToAdmin = async (member: GroupParticipantItem) => {
    if (!isAdmin || member.is_admin) return;

    const nextParticipants = participants.map((p) =>
      String(p.user_id) === String(member.user_id) ? { ...p, is_admin: true } : p
    );
    onParticipantsChange(nextParticipants);
    syncLocalGroupStorage(nextParticipants, isFrozen);

    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (supabase) {
      try {
        const { error } = await supabase
          .from('conversation_participants')
          .update({ role: 'admin' })
          .match({ conversation_id: chatData.id, user_id: member.user_id });
        if (error && isValidUuid(chatData.id) && isValidUuid(member.user_id)) {
          await supabase
            .from('chat_participants')
            .update({ is_admin: true })
            .match({ chat_id: chatData.id, user_id: member.user_id });
        }
      } catch {}

      if (currentUser?.id) {
        void emitGroupSystemEvent({
          client: supabase,
          groupId: chatData.id,
          senderId: String(currentUser.id),
          eventText: `تم تعيين ${member.name} مشرفاً`,
        });
      }
    }

    showToast(`تم تعيين ${member.name} مشرفاً للمجموعة`, undefined, 'success');
  };

  const removeMember = async (memberId: string) => {
    if (!isAdmin) return;
    const targetMember = participants.find(
      (p) => String(p.id) === String(memberId) || String(p.user_id) === String(memberId)
    );
    const nextParticipants = participants.filter(
      (p) => String(p.id) !== String(memberId) && String(p.user_id) !== String(memberId)
    );

    onParticipantsChange(nextParticipants);
    syncLocalGroupStorage(nextParticipants, isFrozen);

    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (supabase) {
      try {
        const { error } = await supabase
          .from('conversation_participants')
          .delete()
          .match({ conversation_id: chatData.id, user_id: memberId });
        if (error && isValidUuid(chatData.id) && isValidUuid(memberId)) {
          await supabase
            .from('chat_participants')
            .delete()
            .match({ chat_id: chatData.id, user_id: memberId });
        }
      } catch (err) {
        console.warn('Error removing member from Supabase:', err);
      }

      if (currentUser?.id && targetMember?.name) {
        void emitGroupSystemEvent({
          client: supabase,
          groupId: chatData.id,
          senderId: String(currentUser.id),
          eventText: `أزال المشرف ${targetMember.name} من المجموعة`,
        });
      }
    }

    showToast(
      `تم حذف ${targetMember?.name || 'العضو'} من المجموعة`,
      undefined,
      'info'
    );
  };

  const cleanGroupAvatar = chatData.avatar_url ? stripBase64Url(chatData.avatar_url) : '';

  return (
    <AnimatedModal
      isOpen={isOpen}
      onClose={onClose}
      variant="fullscreen"
      zIndexClass="z-[120]"
      ariaLabel="إعدادات المجموعة"
      panelClassName="bg-[#F6F6F9] dark:bg-[#000000] text-[#09090B] dark:text-white flex flex-col select-none font-sans"
    >
      {/* 1. Single-Back Sticky Top Bar (ZERO duplicate close button) */}
      <header className="sticky top-0 z-20 h-14 px-4 bg-white/90 dark:bg-[#000000]/85 backdrop-blur-xl border-b border-zinc-200/80 dark:border-white/[0.06] flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="رجوع"
          className="w-9 h-9 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] text-[#09090B] dark:text-white hover:bg-zinc-200/80 dark:hover:bg-white/[0.12] flex items-center justify-center active:scale-90 transition-all cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
        </button>

        <h2 className="text-[16px] font-bold text-[#09090B] dark:text-white">
          إعدادات المجموعة
        </h2>

        <div className="w-9" aria-hidden="true" />
      </header>

      {/* Scrollable Screen Body */}
      <div className="flex-1 overflow-y-auto scroll-container pb-24">
        <div className="max-w-xl mx-auto w-full">
          {/* 2. Centered Luxury Group Identity Hero */}
          <section className="pt-6 pb-5 px-4 flex flex-col items-center text-center">
            <div className="relative">
              <div
                onClick={isAdmin ? () => avatarFileInputRef.current?.click() : undefined}
                className={`w-20 h-20 rounded-full bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] p-[2px] shadow-[0_0_28px_rgba(192,38,211,0.3)] ${
                  isAdmin ? 'cursor-pointer active:scale-95 transition-transform' : ''
                }`}
              >
                <div className="w-full h-full rounded-full overflow-hidden bg-white dark:bg-[#0B0B0F] flex items-center justify-center">
                  {cleanGroupAvatar ? (
                    <img
                      src={cleanGroupAvatar}
                      alt={chatData.group_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Users className="w-8 h-8 text-[#C026D3] dark:text-[#E879F9]" />
                  )}
                </div>
              </div>

              {isAdmin && (
                <>
                  <button
                    type="button"
                    disabled={isUploadingAvatar}
                    onClick={() => avatarFileInputRef.current?.click()}
                    title="تغيير صورة المجموعة"
                    className="absolute -bottom-0.5 -left-0.5 w-7 h-7 rounded-full bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white flex items-center justify-center ring-2 ring-[#F6F6F9] dark:ring-[#000000] shadow-[0_0_12px_rgba(192,38,211,0.5)] cursor-pointer active:scale-90 transition-transform"
                  >
                    {isUploadingAvatar ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <input
                    ref={avatarFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleGroupAvatarChange}
                  />
                </>
              )}
            </div>

            {isEditingName && isAdmin ? (
              <div className="mt-3 flex items-center gap-2 w-full max-w-xs">
                <input
                  type="text"
                  value={draftGroupName}
                  onChange={(e) => setDraftGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSaveGroupName();
                    } else if (e.key === 'Escape') {
                      setIsEditingName(false);
                      setDraftGroupName(chatData.group_name);
                    }
                  }}
                  autoFocus
                  maxLength={60}
                  className="flex-1 h-9 px-3.5 rounded-full bg-white dark:bg-white/[0.06] border border-fuchsia-500/45 text-sm font-bold text-center text-[#09090B] dark:text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveGroupName()}
                  disabled={isSavingName}
                  className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#7C3AED] to-[#C026D3] text-white flex items-center justify-center shrink-0 cursor-pointer active:scale-90 transition-transform"
                >
                  <Check className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="mt-3 flex items-center justify-center gap-1.5 max-w-full">
                <h3 className="text-[20px] font-bold text-[#09090B] dark:text-white truncate">
                  {chatData.group_name}
                </h3>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setIsEditingName(true)}
                    title="تعديل اسم المجموعة"
                    className="w-7 h-7 rounded-full bg-zinc-200/70 dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            <span className="mt-1.5 px-3 py-0.5 rounded-full bg-zinc-200/70 dark:bg-white/[0.06] text-[12px] text-zinc-600 dark:text-zinc-400 tabular-nums font-medium">
              {participants.length} / {MAX_GROUP_MEMBERS} عضو
            </span>
          </section>

          {/* 3. Modern 3-Tile Quick Action Strip */}
          <section className="mx-4 grid grid-cols-3 gap-2.5">
            {/* Tile 1: إضافة أعضاء */}
            <button
              type="button"
              onClick={() => {
                if (!isAdmin) {
                  showToast('فقط المشرفون يمكنهم إضافة أعضاء جدد', undefined, 'info');
                  return;
                }
                setIsAddFriendOpen((prev) => !prev);
              }}
              className={`py-3.5 px-2 rounded-[20px] border flex flex-col items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer ${
                isAddFriendOpen
                  ? 'bg-fuchsia-50 border-fuchsia-300 dark:bg-fuchsia-500/[0.1] dark:border-fuchsia-400/30'
                  : 'bg-white border-zinc-200/80 dark:bg-[#0B0B0F] dark:border-white/[0.07]'
              }`}
            >
              <span className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#7C3AED]/20 to-[#F472B6]/20 text-[#C026D3] dark:text-[#E879F9] flex items-center justify-center">
                <UserPlus className="w-4 h-4" />
              </span>
              <span className="text-[12.5px] font-semibold text-[#09090B] dark:text-zinc-200">
                إضافة أعضاء
              </span>
            </button>

            {/* Tile 2: كتم / مكتوم */}
            <button
              type="button"
              onClick={toggleMute}
              className="py-3.5 px-2 rounded-[20px] border bg-white border-zinc-200/80 dark:bg-[#0B0B0F] dark:border-white/[0.07] flex flex-col items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
            >
              <span
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                  isMuted
                    ? 'bg-fuchsia-500/15 text-[#C026D3] dark:text-[#E879F9]'
                    : 'bg-zinc-100 text-zinc-700 dark:bg-white/[0.07] dark:text-zinc-300'
                }`}
              >
                {isMuted ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
              </span>
              <span className="text-[12.5px] font-semibold text-[#09090B] dark:text-zinc-200">
                {isMuted ? 'مكتوم' : 'كتم'}
              </span>
            </button>

            {/* Tile 3: مغادرة */}
            <button
              type="button"
              onClick={handleLeaveGroup}
              className="py-3.5 px-2 rounded-[20px] border bg-rose-500/[0.06] border-rose-500/15 flex flex-col items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
            >
              <span className="w-10 h-10 rounded-full bg-rose-500/12 text-rose-500 dark:text-rose-400 flex items-center justify-center">
                <LogOut className="w-4 h-4" />
              </span>
              <span className="text-[12.5px] font-semibold text-rose-500 dark:text-rose-400">
                مغادرة
              </span>
            </button>
          </section>

          {/* Expandable Add Members Card (Admins Only) */}
          {isAdmin && isAddFriendOpen && (
            <section className="mx-4 mt-4 rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] p-4 space-y-3 animate-in fade-in slide-in-from-top-2 duration-150">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-bold text-[#09090B] dark:text-white flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-[#C026D3] dark:text-[#E879F9]" />
                  <span>إضافة أعضاء جدد</span>
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[11.5px] font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {projectedMemberCount} / {MAX_GROUP_MEMBERS}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAddFriendOpen(false)}
                    aria-label="إغلاق لوحة الإضافة"
                    className="w-6 h-6 rounded-full bg-zinc-100 dark:bg-white/[0.06] text-zinc-500 dark:text-zinc-400 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {(limitReachedWarning || isAtMaxCapacity) && (
                <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-300 text-xs font-semibold">
                  {MAX_GROUP_MEMBERS_WARNING}
                </div>
              )}

              <div className="h-10 px-3.5 rounded-full bg-[#F4F4F8] dark:bg-white/[0.05] border border-zinc-200 dark:border-white/[0.07] focus-within:border-fuchsia-500/45 flex items-center gap-2 transition-colors">
                <Search className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" />
                <input
                  type="text"
                  value={addSearchQuery}
                  onChange={(e) => setAddSearchQuery(e.target.value)}
                  placeholder="ابحث عن صديق أو متابع..."
                  className="flex-1 min-w-0 bg-transparent text-[13px] text-[#09090B] dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 outline-none"
                />
                {isSearchingRemote && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-fuchsia-500 shrink-0" />
                )}
              </div>

              {nonMembers.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-5">
                  لا يوجد أعضاء متاحون للإضافة حالياً
                </p>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-0.5 no-scrollbar">
                  {nonMembers.map((u) => {
                    const uid = String(u.id);
                    const isSelected = selectedToAddIds.has(uid);
                    const displayName = getUserDisplayName(u);
                    const avatarSrc =
                      stripBase64Url(u.avatar || (u as any).avatar_url || '') || DEFAULT_AVATAR;
                    const handleStr = (u.handle || `@${u.username || 'user'}`).startsWith('@')
                      ? u.handle || `@${u.username || 'user'}`
                      : `@${u.handle}`;

                    return (
                      <div
                        key={uid}
                        onClick={() => toggleSelectToAdd(uid)}
                        className="flex items-center justify-between py-2 px-2.5 rounded-[14px] hover:bg-[#F4F4F8] dark:hover:bg-white/[0.04] cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={avatarSrc}
                            alt={displayName}
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.src = DEFAULT_AVATAR;
                            }}
                            className="w-10 h-10 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/10 shrink-0 bg-zinc-200 dark:bg-zinc-900"
                          />
                          <div className="flex flex-col min-w-0 text-right">
                            <span className="text-[13.5px] font-semibold text-[#09090B] dark:text-white truncate">
                              {displayName}
                            </span>
                            <span
                              dir="ltr"
                              className="text-[11.5px] text-zinc-500 dark:text-zinc-400 truncate text-right"
                            >
                              {handleStr}
                            </span>
                          </div>
                        </div>

                        <div
                          className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all shrink-0 ${
                            isSelected
                              ? 'border-transparent bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-[0_0_12px_rgba(192,38,211,0.45)]'
                              : 'border-zinc-300 dark:border-zinc-600'
                          }`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedToAddIds.size > 0 && (
                <button
                  type="button"
                  disabled={isAddingMembers}
                  onClick={() => void addUsersBatchToGroup(Array.from(selectedToAddIds))}
                  className="w-full h-11 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[13.5px] font-bold shadow-[0_0_18px_rgba(192,38,211,0.38)] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-45"
                >
                  {isAddingMembers
                    ? 'جاري إضافة الأعضاء...'
                    : `إضافة الأعضاء (${selectedToAddIds.size})`}
                </button>
              )}
            </section>
          )}

          {/* 4. Sleek Admin Control Card — "تجميد المجموعة" */}
          {isAdmin && (
            <section className="mx-4 mt-4">
              <div className="px-4 py-3.5 rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-[13px] bg-fuchsia-500/12 border border-fuchsia-400/20 text-[#C026D3] dark:text-[#E879F9] flex items-center justify-center shrink-0">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 text-right">
                    <p className="text-[14.5px] font-semibold text-[#09090B] dark:text-white leading-snug">
                      تجميد المجموعة
                    </p>
                    <p className="text-[12px] text-zinc-500 mt-0.5 leading-snug">
                      منع الأعضاء من إرسال الرسائل
                    </p>
                  </div>
                </div>

                {/* Signature iOS-Smooth вιѕнσ Toggle Switch */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={isFrozen}
                  aria-label="تجميد المجموعة"
                  disabled={isUpdatingFreeze}
                  onClick={() => void toggleFreezeChat()}
                  dir="ltr"
                  className={`w-[46px] h-[26px] rounded-full p-[3px] transition-all duration-200 flex items-center shrink-0 cursor-pointer disabled:opacity-60 ${
                    isFrozen
                      ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] shadow-[0_0_12px_rgba(192,38,211,0.45)]'
                      : 'bg-zinc-300 dark:bg-white/[0.14]'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                      isFrozen ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </section>
          )}

          {/* 5. Calm, Clutter-Free Members List Card */}
          <section className="mx-4 mt-5">
            <div className="px-1 mb-2.5 flex items-center justify-between">
              <span className="text-[13px] font-semibold text-zinc-500 dark:text-zinc-400">
                أعضاء المجموعة
              </span>
              <span className="text-[12px] text-zinc-500 tabular-nums">
                {participants.length} / {MAX_GROUP_MEMBERS}
              </span>
            </div>

            <div className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] divide-y divide-zinc-200/70 dark:divide-white/[0.05] overflow-hidden">
              {participants.map((member) => {
                const memberUid = String(member.user_id || member.id);
                const contextProfile = users.find((u) => String(u.id) === memberUid);
                const resolvedName = contextProfile
                  ? getUserDisplayName(contextProfile, member.name)
                  : member.name;
                const resolvedAvatar =
                  stripBase64Url(
                    contextProfile?.avatar || (contextProfile as any)?.avatar_url || member.avatar || ''
                  ) || DEFAULT_AVATAR;
                const isMemberMe = memberUid === myIdStr;
                const isMemberCreator = Boolean(creatorIdStr && memberUid === creatorIdStr);
                const canManageMember = isAdmin && !isMemberMe && !isMemberCreator;
                const online = Boolean(isUserOnline?.(contextProfile || memberUid));

                return (
                  <div
                    key={memberUid}
                    onClick={() => {
                      onClose();
                      openUserProfile(contextProfile || memberUid);
                    }}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F4F4F8]/70 dark:hover:bg-white/[0.03] active:bg-zinc-200/60 dark:active:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    {/* Right: Circular Avatar with Online Dot + Name & Admin Pill */}
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="relative shrink-0">
                        <img
                          src={resolvedAvatar}
                          alt={resolvedName}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.src = DEFAULT_AVATAR;
                          }}
                          className="w-10 h-10 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/10 bg-zinc-200 dark:bg-zinc-900"
                        />
                        {online && (
                          <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0B0B0F]" />
                        )}
                      </div>

                      <div className="flex flex-col min-w-0 text-right">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[14.5px] font-semibold text-[#09090B] dark:text-white truncate">
                            {resolvedName}
                          </span>
                          <LevelBadge
                            user={{
                              ...contextProfile,
                              ...member,
                              username: (member as any).username || contextProfile?.username || resolvedName,
                              email: (member as any).email || contextProfile?.email,
                            }}
                            level={member.level ?? contextProfile?.level}
                            xp={member.xp ?? contextProfile?.xp}
                            points={member.points ?? contextProfile?.points}
                            size="sm"
                          />
                          {member.is_admin && (
                            <span className="px-2 py-0.5 rounded-full bg-fuchsia-500/15 border border-fuchsia-400/25 text-[#C026D3] dark:text-[#E879F9] text-[10.5px] font-bold shrink-0">
                              مشرف
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Left: Calm Subtle Admin Actions */}
                    {canManageMember && (
                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {!member.is_admin && (
                          <button
                            type="button"
                            onClick={() => void promoteMemberToAdmin(member)}
                            title="تعيين كمشرف"
                            aria-label="تعيين كمشرف"
                            className="w-8 h-8 rounded-full bg-fuchsia-500/[0.08] text-[#C026D3]/80 dark:text-[#E879F9]/80 hover:bg-fuchsia-500/20 hover:text-[#C026D3] dark:hover:text-[#E879F9] flex items-center justify-center active:scale-90 transition-all cursor-pointer"
                          >
                            <Shield className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void removeMember(memberUid)}
                          title="إزالة من المجموعة"
                          aria-label="إزالة من المجموعة"
                          className="w-8 h-8 rounded-full bg-rose-500/[0.08] text-rose-500/80 dark:text-rose-400/80 hover:bg-rose-500/20 hover:text-rose-500 dark:hover:text-rose-400 flex items-center justify-center active:scale-90 transition-all cursor-pointer"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Creator-Only Delete Group Section */}
          {isCreator && (
            <section className="mx-4 mt-5">
              {!confirmDeleteOpen ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="w-full h-11 rounded-[18px] bg-rose-500/[0.07] hover:bg-rose-500/[0.14] border border-rose-500/20 text-rose-500 dark:text-rose-400 text-[13.5px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>حذف المجموعة نهائياً</span>
                </button>
              ) : (
                <div className="p-4 rounded-[22px] bg-rose-500/[0.08] border border-rose-500/25 space-y-3 bisho-modal-in">
                  <p className="text-[13px] font-semibold text-rose-600 dark:text-rose-200 text-center">
                    هل أنت متأكد من حذف المجموعة نهائياً لجميع الأعضاء؟
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen(false)}
                      className="flex-1 h-9 rounded-full bg-white dark:bg-white/[0.08] text-[#09090B] dark:text-white text-xs font-semibold cursor-pointer active:scale-[0.96] transition-transform duration-150"
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      disabled={isDeletingGroup}
                      onClick={handleDeleteGroup}
                      className="flex-1 h-9 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 active:scale-[0.96] transition-transform duration-150"
                    >
                      {isDeletingGroup ? 'جاري الحذف...' : 'تأكيد الحذف'}
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </AnimatedModal>
  );
};

export default GroupSettingsModal;
