import React, { useState, useMemo, useEffect, useRef } from 'react';
import { X, Users, Check, Search, Loader2 } from 'lucide-react';
import { AnimatedSheet } from './MotionPrimitives';
import { useEva } from '../context/EvaContext';
import { EvaUser } from '../types';
import { getSupabaseClient, isValidUuid, supabase as defaultSupabase } from '../lib/supabase';
import { normalizeUser, DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';
import { getUserDisplayName, sanitizeSearchQuery } from '../lib/usernameUtils';
import { formatGroupSystemEvent } from '../lib/chatUtils';
import { uploadImageToCloudinary, stripBase64Url } from '../services/cloudinaryService';
import { moderateMediaBeforeUpload } from '../lib/mediaModeration';
import { InlineModerationAlert } from './InlineModerationAlert';

export interface GroupChatRecord {
  id: string;
  type: 'group';
  group_name: string;
  avatar_url?: string;
  created_by: string;
  created_at: string;
  joined_at?: string;
  participants: string[];
  admin_ids?: string[];
  is_frozen?: boolean;
  last_message?: {
    id?: string;
    text: string;
    created_at: string;
    sender_id: string;
    message_type?: string;
    media_url?: string;
  } | null;
}

export const GROUP_CHATS_STORAGE_KEY = 'eva_group_chats';

function getActiveSessionUserId(): string {
  try {
    const raw =
      localStorage.getItem('eva_persistent_user_session') ||
      localStorage.getItem('eva_session_user');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.id) return String(parsed.id);
    }
    const directId = localStorage.getItem('eva_current_user_id');
    return directId ? String(directId) : '';
  } catch {
    return '';
  }
}

export const MAX_GROUP_MEMBERS = 50;
export const MAX_GROUP_MEMBERS_WARNING = 'الحد الأقصى لأعضاء المجموعة هو 50 عضواً فقط';

export function isMaxGroupMembersError(error: any): boolean {
  if (!error) return false;
  const combined = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`;
  return combined.includes('MAX_GROUP_MEMBERS_REACHED');
}

function loadAllRawGroupChats(): GroupChatRecord[] {
  try {
    const raw = localStorage.getItem(GROUP_CHATS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function loadSavedGroupChats(userId?: string): GroupChatRecord[] {
  try {
    const targetUserId = String(userId ?? getActiveSessionUserId()).trim();
    if (!targetUserId) return [];
    const parsed = loadAllRawGroupChats();
    return parsed.filter(
      (g: any) =>
        g &&
        (String(g.created_by || '') === targetUserId ||
          (Array.isArray(g.participants) && g.participants.map(String).includes(targetUserId)))
    );
  } catch {
    return [];
  }
}

export function saveGroupChatRecord(group: GroupChatRecord, userId?: string): GroupChatRecord[] {
  const allExisting = loadAllRawGroupChats();
  const prevExisting = allExisting.find((g) => String(g.id) === String(group.id));
  const mergedGroup: GroupChatRecord = {
    ...(prevExisting || {}),
    ...group,
    avatar_url: group.avatar_url || prevExisting?.avatar_url || undefined,
  };
  const filteredAll = allExisting.filter((g) => String(g.id) !== String(group.id));
  const updatedAll = [mergedGroup, ...filteredAll];
  try {
    localStorage.setItem(GROUP_CHATS_STORAGE_KEY, JSON.stringify(updatedAll));
  } catch {}
  return loadSavedGroupChats(userId);
}

export function replaceSavedGroupChats(groups: GroupChatRecord[], userId?: string): GroupChatRecord[] {
  try {
    const targetUserId = String(userId ?? getActiveSessionUserId()).trim();
    const allExisting = loadAllRawGroupChats();
    const prevById = new Map(allExisting.map((g) => [String(g.id), g]));
    const enrichedGroups = groups.map((g) => {
      const prev = prevById.get(String(g.id));
      return {
        ...g,
        avatar_url: g.avatar_url || prev?.avatar_url || undefined,
      };
    });
    const othersOnly = targetUserId
      ? allExisting.filter(
          (g) =>
            !enrichedGroups.some((ng) => String(ng.id) === String(g.id)) &&
            !(
              String(g.created_by || '') === targetUserId ||
              (Array.isArray(g.participants) && g.participants.map(String).includes(targetUserId))
            )
        )
      : [];
    localStorage.setItem(GROUP_CHATS_STORAGE_KEY, JSON.stringify([...enrichedGroups, ...othersOnly]));
  } catch {}
  return groups;
}

export function clearSavedGroupChats(): void {
  try {
    localStorage.removeItem(GROUP_CHATS_STORAGE_KEY);
  } catch {}
}

export function removeGroupChatRecord(groupId: string, userId?: string): GroupChatRecord[] {
  const allExisting = loadAllRawGroupChats();
  const updatedAll = allExisting.filter((g) => String(g.id) !== String(groupId));
  try {
    localStorage.setItem(GROUP_CHATS_STORAGE_KEY, JSON.stringify(updatedAll));
  } catch {}
  return loadSavedGroupChats(userId);
}

export function groupRecordToChatEntity(group: GroupChatRecord): EvaUser & {
  type: 'group';
  isGroup: boolean;
  group_name: string;
  avatar_url?: string;
  participants: string[];
  created_by: string;
  created_at: string;
  joined_at?: string;
  admin_ids: string[];
  is_frozen: boolean;
} {
  const createdAtIso = group.joined_at || group.created_at || new Date().toISOString();
  const cleanAvatar = group.avatar_url ? stripBase64Url(group.avatar_url) : '';
  const baseUser = normalizeUser({
    id: group.id,
    username: group.group_name,
    handle: `@group_${group.id.slice(0, 6)}`,
    avatar: cleanAvatar || '',
    avatar_url: cleanAvatar || '',
    level: 1,
    xp: 0,
    created_at: createdAtIso,
    createdAt: createdAtIso,
    followers: group.participants || [],
    following: [],
  });
  return {
    ...baseUser,
    avatar: cleanAvatar || '',
    avatar_url: cleanAvatar || undefined,
    createdAt: createdAtIso,
    created_at: createdAtIso,
    joined_at: group.joined_at || createdAtIso,
    type: 'group',
    isGroup: true,
    group_name: group.group_name,
    participants: group.participants || [],
    created_by: group.created_by || '',
    admin_ids: group.admin_ids || (group.created_by ? [group.created_by] : []),
    is_frozen: Boolean(group.is_frozen),
  };
}

export async function emitGroupSystemEvent({
  client,
  groupId,
  senderId,
  eventText,
}: {
  client: any;
  groupId: string;
  senderId: string;
  eventText: string;
}): Promise<void> {
  if (!client || !groupId || !senderId || !eventText) return;
  const encoded = formatGroupSystemEvent(eventText);
  const nowIso = new Date().toISOString();
  const basePayload = {
    sender_id: senderId,
    receiver_id: groupId,
    content: encoded,
    created_at: nowIso,
  };
  const extendedPayload = {
    ...basePayload,
    text: encoded,
    conversation_id: groupId,
    is_read: false,
  };

  try {
    const { error: evaErr } = await client.from('eva_messages').insert([extendedPayload]);
    if (evaErr) {
      const { error: evaBaseErr } = await client.from('eva_messages').insert([basePayload]);
      if (evaBaseErr) {
        const { error: msgErr } = await client.from('messages').insert([extendedPayload]);
        if (msgErr) {
          await client.from('messages').insert([basePayload]);
        }
      }
    }
  } catch {}

  try {
    void client.channel('global_chat').send({
      type: 'broadcast',
      event: 'shout',
      payload: {
        ...extendedPayload,
        message_type: 'system',
      },
    });
  } catch {}
}

interface CreateGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGroupCreated: (groupEntity: ReturnType<typeof groupRecordToChatEntity>) => void;
}

export const CreateGroupModal: React.FC<CreateGroupModalProps> = ({
  isOpen,
  onClose,
  onGroupCreated,
}) => {
  const { currentUser, users, setUsers, showToast, supabaseConfig, isUserOnline, registerBackHandler } = useEva();
  const [groupName, setGroupName] = useState('');
  const [groupAvatarUrl, setGroupAvatarUrl] = useState<string>('');
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());
  const [memberSearch, setMemberSearch] = useState('');
  const [remoteUsers, setRemoteUsers] = useState<EvaUser[]>([]);
  const [isSearchingRemote, setIsSearchingRemote] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [limitReachedWarning, setLimitReachedWarning] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen || !registerBackHandler) return;
    return registerBackHandler(() => {
      onClose();
      return true;
    });
  }, [isOpen, registerBackHandler, onClose]);

  // Live Supabase search for members when typing (merged cleanly with context users)
  useEffect(() => {
    if (!isOpen) return;
    const cleanQ = sanitizeSearchQuery(memberSearch).trim();
    if (!cleanQ) {
      setRemoteUsers([]);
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
            .select('id, username, handle, avatar, avatar_url, level, xp, bio')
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

        const normalized = Array.from(map.values())
          .filter((u: any) => String(u.id) !== String(currentUser?.id))
          .map((u: any) =>
            normalizeUser({
              ...u,
              avatar: stripBase64Url(u.avatar || u.avatar_url || '') || undefined,
            })
          );

        setRemoteUsers(normalized);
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
  }, [isOpen, memberSearch, currentUser?.id, supabaseConfig, setUsers]);

  const mergedAllUsers = useMemo(() => {
    const map = new Map<string, EvaUser>();
    users.forEach((u) => {
      if (u?.id && String(u.id) !== String(currentUser?.id) && !(u as any).isGroup) {
        map.set(String(u.id), u);
      }
    });
    remoteUsers.forEach((u) => {
      if (u?.id && String(u.id) !== String(currentUser?.id) && !(u as any).isGroup) {
        const prev = map.get(String(u.id));
        map.set(String(u.id), prev ? { ...prev, ...u } : u);
      }
    });
    return Array.from(map.values());
  }, [users, remoteUsers, currentUser?.id]);

  const availableUsers = useMemo(() => {
    if (!memberSearch.trim()) return mergedAllUsers;
    const q = sanitizeSearchQuery(memberSearch).toLowerCase();
    return mergedAllUsers.filter((u) => {
      const display = getUserDisplayName(u).toLowerCase();
      const uname = (u.username || '').toLowerCase();
      const handle = (u.handle || '').toLowerCase();
      return display.includes(q) || uname.includes(q) || handle.includes(q);
    });
  }, [mergedAllUsers, memberSearch]);

  const selectedUsersList = useMemo(() => {
    return Array.from(selectedUserIds)
      .map((id) => mergedAllUsers.find((u) => String(u.id) === String(id)))
      .filter((u): u is EvaUser => Boolean(u));
  }, [selectedUserIds, mergedAllUsers]);


  const totalMembersCount = 1 + selectedUserIds.size;
  const isAtMaxCapacity = totalMembersCount >= MAX_GROUP_MEMBERS;

  const [groupAvatarError, setGroupAvatarError] = useState<string | null>(null);

  const handleGroupPhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;

    setGroupAvatarError(null);
    setIsUploadingAvatar(true);
    try {
      const modResult = await moderateMediaBeforeUpload(file, 'avatar');
      if (modResult.decision !== 'approve') {
        setGroupAvatarError(modResult.reason_ar || 'تم رفض الصورة لأنها تخالف سياسة المحتوى');
        setIsUploadingAvatar(false);
        return;
      }
      const cloudUrl = await uploadImageToCloudinary(file);
      if (cloudUrl) {
        setGroupAvatarUrl(cloudUrl);
      }
    } catch (err: any) {
      showToast('تعذر رفع صورة المجموعة', err?.message, 'error');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const toggleSelectUser = (userId: string) => {
    if (selectedUserIds.has(userId)) {
      setSelectedUserIds((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
      setLimitReachedWarning(false);
      return;
    }

    if (1 + selectedUserIds.size >= MAX_GROUP_MEMBERS) {
      setLimitReachedWarning(true);
      showToast(MAX_GROUP_MEMBERS_WARNING, undefined, 'error');
      return;
    }

    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      next.add(userId);
      return next;
    });
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = groupName.trim();
    if (!trimmedName) {
      showToast('يرجى إدخال اسم المجموعة', undefined, 'error');
      return;
    }
    if (selectedUserIds.size === 0) {
      showToast('يرجى اختيار عضو واحد على الأقل للمجموعة', undefined, 'error');
      return;
    }
    if (!currentUser?.id) {
      showToast('يجب تسجيل الدخول لإنشاء مجموعة', undefined, 'error');
      return;
    }

    const allParticipantIds = Array.from(
      new Set([String(currentUser.id), ...Array.from(selectedUserIds).map(String)])
    );

    if (allParticipantIds.length > MAX_GROUP_MEMBERS) {
      setLimitReachedWarning(true);
      showToast(MAX_GROUP_MEMBERS_WARNING, undefined, 'error');
      return;
    }

    setIsCreating(true);
    const nowIso = new Date().toISOString();
    const cleanGroupAvatar = groupAvatarUrl.trim() || undefined;

    let createdChatId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
          });
    const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();

    try {
      if (client) {
        const baseConvPayload: Record<string, any> = {
          id: createdChatId,
          type: 'group',
          name: trimmedName,
          group_name: trimmedName,
          user_id: currentUser.id,
          created_by: currentUser.id,
          is_frozen: false,
          created_at: nowIso,
          ...(cleanGroupAvatar ? { avatar_url: cleanGroupAvatar } : {}),
        };

        const { error: convErr } = await client.from('conversations').insert([baseConvPayload]);

        if (convErr) {
          const { error: withoutAvatarErr } = await client.from('conversations').insert([
            {
              id: createdChatId,
              type: 'group',
              name: trimmedName,
              group_name: trimmedName,
              user_id: currentUser.id,
              created_by: currentUser.id,
              is_frozen: false,
              created_at: nowIso,
            },
          ]);

          if (withoutAvatarErr) {
            const { error: retryErr } = await client.from('conversations').insert([
              {
                id: createdChatId,
                type: 'group',
                name: trimmedName,
                user_id: currentUser.id,
              },
            ]);

            if (retryErr) {
              const { error: minErr } = await client.from('conversations').insert([
                {
                  id: createdChatId,
                  type: 'group',
                  name: trimmedName,
                },
              ]);
              if (minErr) {
                const { data: chatRow, error: chatErr } = await client
                  .from('chats')
                  .insert([
                    {
                      id: createdChatId,
                      type: 'group',
                      group_name: trimmedName,
                      created_by: currentUser.id,
                      is_frozen: false,
                      created_at: nowIso,
                      ...(cleanGroupAvatar ? { avatar_url: cleanGroupAvatar } : {}),
                    },
                  ])
                  .select('*')
                  .maybeSingle();

                if (!chatErr && chatRow?.id) {
                  createdChatId = String(chatRow.id);
                }
              }
            }
          }
        }

        const participantRows = allParticipantIds.map((uid) => ({
          conversation_id: createdChatId,
          user_id: uid,
          role: String(uid) === String(currentUser.id) ? 'admin' : 'member',
          joined_at: nowIso,
        }));

        const { error: cpErr } = await client
          .from('conversation_participants')
          .insert(participantRows);

        if (cpErr) {
          if (isMaxGroupMembersError(cpErr)) {
            setLimitReachedWarning(true);
            showToast(MAX_GROUP_MEMBERS_WARNING, undefined, 'error');
            setIsCreating(false);
            return;
          }

          const validLegacyRows = isValidUuid(createdChatId)
            ? allParticipantIds
                .filter((uid) => isValidUuid(uid))
                .map((uid) => ({
                  chat_id: createdChatId,
                  user_id: uid,
                  is_admin: String(uid) === String(currentUser.id),
                }))
            : [];
          if (validLegacyRows.length > 0) {
            await client.from('chat_participants').insert(validLegacyRows);
          }
        }

        // Record initial group creation system event
        const creatorDisplayName = getUserDisplayName(currentUser, currentUser.username || 'مستخدم');
        void emitGroupSystemEvent({
          client,
          groupId: createdChatId,
          senderId: String(currentUser.id),
          eventText: `أنشأ ${creatorDisplayName} المجموعة`,
        });

        try {
          void client.channel('public:conversation_participants').send({
            type: 'broadcast',
            event: 'group_member_added',
            payload: {
              chat: {
                id: createdChatId,
                type: 'group',
                name: trimmedName,
                group_name: trimmedName,
                ...(cleanGroupAvatar ? { avatar_url: cleanGroupAvatar } : {}),
                created_by: String(currentUser.id),
                created_at: nowIso,
                participants: allParticipantIds,
                is_frozen: false,
              },
              user_ids: allParticipantIds,
            },
          });
        } catch {}
      }

      const groupRecord: GroupChatRecord = {
        id: createdChatId,
        type: 'group',
        group_name: trimmedName,
        ...(cleanGroupAvatar ? { avatar_url: cleanGroupAvatar } : {}),
        created_by: String(currentUser.id),
        created_at: nowIso,
        joined_at: nowIso,
        participants: allParticipantIds,
        admin_ids: [String(currentUser.id)],
        is_frozen: false,
      };

      saveGroupChatRecord(groupRecord, currentUser.id);
      const groupEntity = groupRecordToChatEntity(groupRecord);

      showToast(`تم إنشاء مجموعة "${trimmedName}" بنجاح`, undefined, 'success');
      setGroupName('');
      setGroupAvatarUrl('');
      setSelectedUserIds(new Set());
      setMemberSearch('');
      setLimitReachedWarning(false);
      onGroupCreated(groupEntity);
      onClose();
    } catch (err: any) {
      if (isMaxGroupMembersError(err)) {
        setLimitReachedWarning(true);
        showToast(MAX_GROUP_MEMBERS_WARNING, undefined, 'error');
        setIsCreating(false);
        return;
      }
      console.error('Create group error:', err);
      const fallbackRecord: GroupChatRecord = {
        id: createdChatId,
        type: 'group',
        group_name: trimmedName,
        ...(cleanGroupAvatar ? { avatar_url: cleanGroupAvatar } : {}),
        created_by: String(currentUser.id),
        created_at: nowIso,
        joined_at: nowIso,
        participants: allParticipantIds,
        admin_ids: [String(currentUser.id)],
        is_frozen: false,
      };
      saveGroupChatRecord(fallbackRecord, currentUser.id);
      const groupEntity = groupRecordToChatEntity(fallbackRecord);
      showToast(`تم إنشاء مجموعة "${trimmedName}" بنجاح`, undefined, 'success');
      onGroupCreated(groupEntity);
      onClose();
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <AnimatedSheet
      isOpen={isOpen}
      onClose={onClose}
      zIndexClass="z-[120]"
      ariaLabel="مجموعة جديدة"
      backdropClassName="bg-black/60 backdrop-blur-[2px]"
      panelClassName="w-full max-w-xl mx-auto h-[88dvh] rounded-t-[28px] bg-white border-t border-zinc-200 dark:bg-[#0B0B0F] dark:border-white/[0.08] shadow-[0_-12px_40px_rgba(0,0,0,0.55)] flex flex-col overflow-hidden"
    >
        {/* Slim Centered Drag Handle */}
        <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-white/15 mx-auto mt-2.5 mb-1 shrink-0" />

        {/* Clean Single-Row Header */}
        <div className="px-5 py-3 border-b border-zinc-200/80 dark:border-white/[0.06] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <h3 className="text-[16.5px] font-bold text-[#09090B] dark:text-white">
              مجموعة جديدة
            </h3>
            <span className="px-2.5 py-0.5 rounded-full bg-fuchsia-500/15 border border-fuchsia-400/20 text-fuchsia-600 dark:text-fuchsia-400 text-[11.5px] font-bold tabular-nums">
              {selectedUserIds.size} / {MAX_GROUP_MEMBERS}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-white/[0.12] flex items-center justify-center active:scale-90 transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Form Container */}
        <form onSubmit={handleCreateGroup} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Clean Group Name Input (with optional tap-to-pick group photo on icon) */}
          <div className="px-5 pt-4 pb-3 shrink-0">
            <div className="h-12 px-4 rounded-[16px] bg-[#F4F4F8] dark:bg-white/[0.05] border border-zinc-200 dark:border-white/[0.08] focus-within:border-fuchsia-500/50 flex items-center gap-3 transition-colors">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={isUploadingAvatar}
                title="اختيار صورة للمجموعة"
                className="w-8 h-8 rounded-full bg-fuchsia-500/12 border border-fuchsia-400/20 flex items-center justify-center text-[#C026D3] dark:text-[#E879F9] shrink-0 overflow-hidden active:scale-90 transition-transform cursor-pointer"
              >
                {isUploadingAvatar ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : groupAvatarUrl ? (
                  <img
                    src={groupAvatarUrl}
                    alt="صورة المجموعة"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Users className="w-4 h-4" />
                )}
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleGroupPhotoPick}
              />

              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="اسم المجموعة (مثال: أصدقاء вιѕнσ...)"
                maxLength={60}
                autoFocus
                className="flex-1 min-w-0 bg-transparent text-[14px] text-[#09090B] dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 outline-none"
              />
            </div>
            {groupAvatarError && (
              <InlineModerationAlert
                reason={groupAvatarError}
                onDismiss={() => setGroupAvatarError(null)}
                className="mt-2.5"
              />
            )}
          </div>

          {/* Selected Members Horizontal Strip */}
          {selectedUsersList.length > 0 && (
            <div className="px-5 pb-3 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
              {selectedUsersList.map((u) => {
                const avatarSrc =
                  stripBase64Url(u.avatar || (u as any).avatar_url || '') || DEFAULT_USER_AVATAR_SVG;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => toggleSelectUser(String(u.id))}
                    className="inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-full bg-fuchsia-500/12 border border-fuchsia-400/25 text-[#09090B] dark:text-white text-[12px] font-medium shrink-0 active:scale-95 transition-transform cursor-pointer"
                  >
                    <img
                      src={avatarSrc}
                      alt={getUserDisplayName(u)}
                      onError={(e) => {
                        e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                      }}
                      className="w-5 h-5 rounded-full object-cover"
                    />
                    <span className="max-w-[92px] truncate">{getUserDisplayName(u)}</span>
                    <X className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-300" />
                  </button>
                );
              })}
            </div>
          )}

          {(limitReachedWarning || isAtMaxCapacity) && (
            <div className="mx-5 mb-2.5 px-3.5 py-2 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-300 text-xs font-semibold flex items-center justify-between shrink-0">
              <span>{MAX_GROUP_MEMBERS_WARNING}</span>
              <button
                type="button"
                onClick={() => setLimitReachedWarning(false)}
                className="text-rose-500 dark:text-rose-400 text-xs px-1 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Sleek Search Pill */}
          <div className="mx-5 mb-2 h-10 px-3.5 rounded-full bg-[#F4F4F8] dark:bg-white/[0.05] border border-zinc-200 dark:border-white/[0.07] focus-within:border-fuchsia-500/45 flex items-center gap-2 shrink-0 transition-colors">
            <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" />
            <input
              type="text"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="ابحث عن صديق أو متابع..."
              className="flex-1 min-w-0 bg-transparent text-[13px] text-[#09090B] dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 outline-none"
            />
            {isSearchingRemote ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-fuchsia-500 shrink-0" />
            ) : memberSearch ? (
              <button
                type="button"
                onClick={() => setMemberSearch('')}
                aria-label="مسح البحث"
                className="w-6 h-6 rounded-full flex items-center justify-center text-zinc-400 hover:text-[#09090B] dark:hover:text-white shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>

          {/* Airy Borderless Member List */}
          <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-0.5 no-scrollbar">
            {availableUsers.length === 0 ? (
              <div className="py-16 text-center text-[13px] text-zinc-500 dark:text-zinc-400">
                {isSearchingRemote ? 'جاري البحث...' : 'لا يوجد أعضاء مطابقون للبحث'}
              </div>
            ) : (
              availableUsers.map((u) => {
                const uid = String(u.id);
                const isSelected = selectedUserIds.has(uid);
                const isDisabledByCap = !isSelected && isAtMaxCapacity;
                const displayName = getUserDisplayName(u);
                const avatarSrc =
                  stripBase64Url(u.avatar || (u as any).avatar_url || '') || DEFAULT_USER_AVATAR_SVG;
                const handleStr = (u.handle || `@${u.username || 'user'}`).startsWith('@')
                  ? u.handle || `@${u.username || 'user'}`
                  : `@${u.handle}`;
                const online = Boolean(isUserOnline?.(u));

                return (
                  <div
                    key={uid}
                    onClick={() => toggleSelectUser(uid)}
                    className={`px-3 py-2.5 rounded-[16px] flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-fuchsia-500/[0.07] dark:bg-fuchsia-500/[0.08]'
                        : isDisabledByCap
                        ? 'opacity-45'
                        : 'hover:bg-[#F4F4F8] dark:hover:bg-white/[0.04] active:bg-zinc-200/70 dark:active:bg-white/[0.06]'
                    }`}
                  >
                    {/* Right: Circular Avatar with Online Dot + Clean 2-Line Text */}
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="relative shrink-0">
                        <img
                          src={avatarSrc}
                          alt={displayName}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                          }}
                          className="w-11 h-11 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/10 bg-zinc-200 dark:bg-zinc-900"
                        />
                        {online && (
                          <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0B0B0F]" />
                        )}
                      </div>

                      <div className="flex flex-col min-w-0 text-right">
                        <span className="text-[14px] font-semibold text-[#09090B] dark:text-white truncate leading-snug">
                          {displayName}
                        </span>
                        <span
                          dir="ltr"
                          className="text-[12px] text-zinc-500 dark:text-zinc-400 truncate text-right"
                        >
                          {handleStr}
                        </span>
                      </div>
                    </div>

                    {/* Left: Sleek Circular Selection Ring */}
                    <div
                      className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all shrink-0 ${
                        isSelected
                          ? 'border-transparent bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-[0_0_12px_rgba(192,38,211,0.45)]'
                          : 'border-zinc-300 dark:border-zinc-600 bg-transparent'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Sticky Frosted Bottom Action Bar */}
          <div className="px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] border-t border-zinc-200/80 dark:border-white/[0.06] bg-white/95 dark:bg-[#0B0B0F]/95 backdrop-blur-xl shrink-0">
            <button
              type="submit"
              disabled={isCreating || isUploadingAvatar || !groupName.trim() || selectedUserIds.size === 0}
              className="w-full h-12 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[14.5px] font-bold shadow-[0_0_22px_rgba(192,38,211,0.4)] active:scale-[0.98] transition-all disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
            >
              {isCreating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري الإنشاء...</span>
                </>
              ) : selectedUserIds.size > 0 ? (
                `إنشاء المجموعة (${selectedUserIds.size})`
              ) : (
                'إنشاء المجموعة'
              )}
            </button>
          </div>
        </form>
      </AnimatedSheet>
  );
};

export default CreateGroupModal;
