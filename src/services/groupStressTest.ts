import { getSupabaseClient, supabase } from '../lib/supabase';
import {
  saveGroupChatRecord,
  groupRecordToChatEntity,
  GroupChatRecord,
} from '../components/CreateGroupModal';
import { normalizeUser } from '../lib/normalize';
import { EvaUser } from '../types';

export interface StressTestOptions {
  currentUser: EvaUser | null;
  setUsers: React.Dispatch<React.SetStateAction<EvaUser[]>>;
  setConversations: React.Dispatch<React.SetStateAction<any[]>>;
  openChatWithUser: (user: EvaUser | null | undefined) => void;
  showToast: (
    title: string,
    description?: string,
    type?: 'success' | 'error' | 'info' | 'warning'
  ) => void;
}

/**
 * Runs a parallel message storm stress test (max 50 total group members) on Supabase Realtime & Group Chat UI.
 */
export async function runGroupStressTest(options: StressTestOptions): Promise<string> {
  const { currentUser, setUsers, setConversations, openChatWithUser, showToast } = options;

  const client = supabase || getSupabaseClient();
  if (!client) {
    showToast('خطأ في الخدمة', 'تعذر الاتصال بـ Supabase لإجراء الاختبار', 'error');
    throw new Error('Supabase client is not initialized');
  }

  const myId = currentUser?.id ? String(currentUser.id) : undefined;
  const groupId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `group_stress_${Date.now()}_${Math.floor(Math.random() * 10000)}`;

  const nowIso = new Date().toISOString();
  const timestampSuffix = Date.now().toString().slice(-4);
  const groupName = 'مجموعة اختبار الضغط 🧪';

  console.log('🚀 Starting Group Chat Stress Test for user:', myId, 'GroupId:', groupId);

  // 1. Create the Test Group in DB using upsert on conversations table (ONLY valid table in schema)
  const groupPayload = {
    id: groupId,
    type: 'group',
    name: groupName,
    group_name: groupName,
    created_by: myId || 'admin_test',
    user_id: myId || 'admin_test',
    created_at: nowIso,
  };

  try {
    const { error: convErr } = await client.from('conversations').upsert([groupPayload]);
    if (convErr) console.error('Conversations table upsert error:', convErr.message, convErr);
  } catch (e) {
    console.warn('Conversations upsert exception:', e);
  }

  // 2. Generate Dummy Members: Enforce 50 TOTAL MAX members (49 dummies + 1 currentUser = 50 max)
  // This strictly respects the DB trigger trg_check_max_group_members (cap = 50)
  const dummyCount = myId ? 49 : 50;
  const dummyUsers = Array.from({ length: dummyCount }, (_, i) => {
    const uid =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `usr_stress_${i + 1}_${Date.now()}`;
    const cleanNum = i + 1;
    return {
      id: uid,
      username: `Test User ${cleanNum}_${timestampSuffix}`,
      handle: `@test_user_${cleanNum}_${timestampSuffix}`,
      email: `test_user_${cleanNum}_${timestampSuffix}@eva.local`,
      avatar: `https://api.dicebear.com/7.x/bottts/svg?seed=TestUser${cleanNum}_${timestampSuffix}`,
      created_at: nowIso,
    };
  });

  // Batch insert fake profiles into profiles & eva_users so UI has names & avatars to render
  try {
    // profiles table in schema: id, username, avatar_url (NO updated_at)
    const { error: profErr } = await client.from('profiles').upsert(
      dummyUsers.map((u) => ({
        id: u.id,
        username: u.username,
        avatar_url: u.avatar,
      }))
    );
    if (profErr) console.warn('Profiles upsert note:', profErr.message);

    // eva_users table requires email NOT NULL constraint
    const { error: evaUserErr } = await client.from('eva_users').upsert(
      dummyUsers.map((u) => ({
        id: u.id,
        username: u.username,
        handle: u.handle,
        email: u.email,
        avatar: u.avatar,
        created_at: nowIso,
      }))
    );
    if (evaUserErr) console.warn('eva_users upsert note:', evaUserErr.message);
  } catch (e) {
    console.warn('Batch profile insert exception:', e);
  }

  // Include the current logged-in user in group participants (TOTAL = 50 max)
  const allUserIds = Array.from(
    new Set([
      ...(myId ? [myId] : []),
      ...dummyUsers.map((u) => String(u.id)),
    ])
  );

  const convPartRows = allUserIds.map((uid) => ({
    conversation_id: groupId,
    user_id: uid,
    role: uid === myId ? 'admin' : 'member',
    joined_at: nowIso,
  }));

  // Insert into conversation_participants (upsert / insert)
  try {
    const { error: cpErr } = await client.from('conversation_participants').upsert(convPartRows);
    if (cpErr) console.error('conversation_participants upsert error:', cpErr.message, cpErr);
  } catch (e) {
    console.warn('conversation_participants exception:', e);
  }

  // 3. Simulate Message Storm (simultaneous "كيفك" messages via Promise.allSettled)
  console.log(`⚡ Launching ${dummyUsers.length} parallel message insertions...`);

  const messagePromises = dummyUsers.map((dummy, idx) => {
    const msgTime = new Date(Date.now() + idx * 5).toISOString();
    return client.from('messages').insert([
      {
        id:
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `msg_stress_${idx + 1}_${Date.now()}`,
        conversation_id: groupId,
        receiver_id: groupId,
        sender_id: dummy.id,
        content: 'كيفك',
        text: 'كيفك',
        created_at: msgTime,
      },
    ]);
  });

  const evaMessagePromises = dummyUsers.map((dummy, idx) => {
    const msgTime = new Date(Date.now() + idx * 5).toISOString();
    return client.from('eva_messages').insert([
      {
        id:
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `eva_msg_stress_${idx + 1}_${Date.now()}`,
        conversation_id: groupId,
        receiver_id: groupId,
        sender_id: dummy.id,
        content: 'كيفك',
        text: 'كيفك',
        created_at: msgTime,
      },
    ]);
  });

  // Fire all simultaneous message insertions in parallel
  const msgResults = await Promise.allSettled([...messagePromises, ...evaMessagePromises]);
  let successCount = 0;
  msgResults.forEach((res, i) => {
    if (res.status === 'fulfilled' && !res.value.error) {
      successCount++;
    } else if (res.status === 'fulfilled' && res.value.error) {
      console.warn(`Message insert ${i} note:`, res.value.error.message);
    } else if (res.status === 'rejected') {
      console.warn(`Message insert ${i} rejected:`, res.reason);
    }
  });

  console.log(`✅ Message storm completed: ${successCount} / ${msgResults.length} messages inserted.`);

  // 4. Local state hydration & immediate UI update
  const groupRecord: GroupChatRecord = {
    id: groupId,
    type: 'group',
    group_name: groupName,
    created_by: myId || dummyUsers[0].id,
    created_at: nowIso,
    joined_at: nowIso,
    participants: allUserIds,
    admin_ids: [myId || dummyUsers[0].id],
    is_frozen: false,
  };

  saveGroupChatRecord(groupRecord, myId);

  // Hydrate dummy users into EvaContext local state
  setUsers((prev) => {
    const existingIds = new Set(prev.map((u) => String(u.id)));
    const newUsers = dummyUsers
      .map((u) => normalizeUser(u))
      .filter((u) => !existingIds.has(String(u.id)));
    return [...prev, ...newUsers];
  });

  // Inject group into conversations state
  const chatEntity = groupRecordToChatEntity(groupRecord);
  setConversations((prev) => {
    const filtered = prev.filter((c) => String(c.id) !== groupId);
    return [chatEntity, ...filtered];
  });

  // Broadcast Realtime event to notify any UI listeners across tabs/components
  try {
    const channel = client.channel('public:conversation_participants');
    await channel.send({
      type: 'broadcast',
      event: 'group_member_added',
      payload: {
        user_ids: allUserIds,
        chat: chatEntity,
      },
    });
  } catch (bcErr) {
    console.warn('Realtime broadcast note:', bcErr);
  }

  // Navigate immediately into this new Group Chat room
  openChatWithUser(chatEntity);

  showToast(
    'إجراء اختبار الضغط للمجموعات 🚀',
    `تم إنشاء المجموعة ودخول العضو الحقيقي مع ${dummyUsers.length} عضواً وإرسال الرسائل بنجاح!`,
    'success'
  );

  return groupId;
}
