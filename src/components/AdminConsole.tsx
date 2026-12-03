import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import { getSupabaseClient } from '../lib/supabase';
import {
  isPendingReviewItem,
  extractSupabaseStorageRef,
} from '../lib/mediaModeration';
import {
  permanentlyDeletePost,
  permanentlyDeleteReel,
} from '../lib/permanentDelete';
import {
  Shield,
  X,
  Users,
  FileText,
  AlertTriangle,
  History,
  Trash2,
  ShieldAlert,
  ShieldCheck,
  Zap,
  CheckCircle2,
  Search,
  Clock,
  RefreshCw,
  RotateCcw,
  Loader2,
  Film,
  Image as ImageIcon,
} from 'lucide-react';

interface PendingModerationItem {
  id: string;
  targetType: 'post' | 'reel' | 'story';
  tableName?: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption: string;
  moderationReason: string;
  createdAt: string;
}

export const AdminConsole: React.FC = () => {
  const {
    isAdminConsoleOpen,
    setIsAdminConsoleOpen,
    currentUser,
    users,
    setUsers,
    posts,
    setPosts,
    reels,
    setReels,
    stories,
    refreshAllStories,
    supabaseConfig,
    reports,
    auditLogs,
    deletePost,
    banUser,
    unbanUser,
    updateUserXp,
    updateUserRole,
    resolveReport,
    showToast,
  } = useEva();

  const [activeTab, setActiveTab] = useState<'pending_review' | 'members' | 'posts' | 'reports' | 'audit'>('pending_review');
  const [search, setSearch] = useState('');
  const [remotePendingItems, setRemotePendingItems] = useState<PendingModerationItem[]>([]);
  const [isLoadingPending, setIsLoadingPending] = useState(false);
  const [processingPendingId, setProcessingPendingId] = useState<string | null>(null);
  const [safetyStatusByUserId, setSafetyStatusByUserId] = useState<
    Record<string, { media_violations_count: number; is_safety_flagged: boolean; safety_flagged_at: string | null }>
  >({});
  const [resettingSafetyUserId, setResettingSafetyUserId] = useState<string | null>(null);
  const [publicReports, setPublicReports] = useState<any[]>([]);
  const [isLoadingPublicReports, setIsLoadingPublicReports] = useState(false);
  const [processingReportId, setProcessingReportId] = useState<string | null>(null);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(null);

  const loadPublicReports = useCallback(async () => {
    if (!isAdminConsoleOpen) return;
    const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) return;
    setIsLoadingPublicReports(true);
    try {
      const { data, error } = await supabase
        .from('reports')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(60);
      if (!error && Array.isArray(data)) {
        setPublicReports(data);
      }
    } catch {
      // ignore if reports table isn't ready
    } finally {
      setIsLoadingPublicReports(false);
    }
  }, [isAdminConsoleOpen, supabaseConfig]);

  useEffect(() => {
    if (!isAdminConsoleOpen) return;
    void loadPublicReports();
    const onNewReport = (e: any) => {
      const rec = e?.detail;
      if (rec) {
        setPublicReports((prev) => [rec, ...prev.filter((r) => String(r.id) !== String(rec.id))]);
      } else {
        void loadPublicReports();
      }
    };
    window.addEventListener('bisho_report_created', onNewReport);
    return () => window.removeEventListener('bisho_report_created', onNewReport);
  }, [isAdminConsoleOpen, loadPublicReports]);

  const handlePublicReportAction = async (
    reportRow: any,
    action: 'delete_content' | 'dismiss'
  ) => {
    const rid = String(reportRow?.id || '');
    if (!rid || processingReportId) return;
    setProcessingReportId(rid);
    try {
      const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (action === 'delete_content' && reportRow?.target_id) {
        const targetId = String(reportRow.target_id);
        if (reportRow.target_type === 'reel') {
          await permanentlyDeleteReel({
            supabase,
            reelId: targetId,
            currentUserId: currentUser?.id,
            allowAdminOverride: true,
          });
          setReels((prev) => prev.filter((r) => String(r.id) !== targetId));
        } else {
          await permanentlyDeletePost({
            supabase,
            postId: targetId,
            currentUserId: currentUser?.id,
            allowAdminOverride: true,
          });
          setPosts((prev) => prev.filter((p) => String(p.id) !== targetId));
        }
      }

      if (supabase) {
        await supabase
          .from('reports')
          .update({ status: 'resolved' })
          .eq('id', reportRow.id);
      }

      setPublicReports((prev) =>
        prev.map((r) => (String(r.id) === rid ? { ...r, status: 'resolved' } : r))
      );
      showToast(
        action === 'delete_content' ? 'تم حذف المحتوى وإغلاق البلاغ بنجاح' : 'تم إغلاق البلاغ',
        undefined,
        'success'
      );
    } catch (err: any) {
      showToast('تعذر تنفيذ الإجراء على البلاغ', err?.message, 'error');
    } finally {
      setProcessingReportId(null);
    }
  };

  const loadPendingModerationItems = useCallback(async () => {
    if (!isAdminConsoleOpen || !currentUser?.id) return;
    setIsLoadingPending(true);
    try {
      const collected: PendingModerationItem[] = [];
      const seen = new Set<string>();

      // 1. Primary: Secure backend admin moderation queue route
      try {
        const res = await fetch('/api/supabase/moderation/pending', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            adminUserId: currentUser.id,
            url: supabaseConfig?.url,
            anonKey: supabaseConfig?.anonKey,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.items)) {
            for (const item of data.items) {
              const key = `${item.targetType}:${item.id}`;
              if (seen.has(key)) continue;
              seen.add(key);
              collected.push(item);
            }
          }
        }
      } catch {}

      // 2. Fallback: Direct Supabase query if backend returned empty
      if (collected.length === 0) {
        const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
        if (supabase) {
          const tablePairs: Array<[string, 'post' | 'reel' | 'story']> = [
            ['eva_posts', 'post'],
            ['posts', 'post'],
            ['eva_reels', 'reel'],
            ['reels', 'reel'],
            ['eva_stories', 'story'],
            ['stories', 'story'],
          ];
          await Promise.all(
            tablePairs.map(async ([tableName, targetType]) => {
              try {
                const { data, error } = await supabase
                  .from(tableName)
                  .select('*')
                  .eq('moderation_status', 'pending_review')
                  .order('created_at', { ascending: false })
                  .limit(30);
                if (!error && Array.isArray(data)) {
                  for (const row of data) {
                    const key = `${targetType}:${row.id}`;
                    if (seen.has(key)) continue;
                    seen.add(key);
                    const rawMedia = String(
                      (row as any).video_url || (row as any).media_url || (row as any).image_url || ''
                    );
                    collected.push({
                      id: String(row.id),
                      targetType,
                      tableName,
                      authorId: String((row as any).author_id || (row as any).user_id || ''),
                      authorName: String(
                        (row as any).user_name || (row as any).username || (row as any).author_name || 'مستخدم'
                      ),
                      authorAvatar: String((row as any).user_avatar || (row as any).author_avatar || ''),
                      mediaUrl: rawMedia,
                      mediaType:
                        targetType === 'reel' ||
                        String((row as any).media_type || '').toLowerCase() === 'video' ||
                        /\.(mp4|mov|webm)(\?|#|$)/i.test(rawMedia)
                          ? 'video'
                          : 'image',
                      caption: String((row as any).caption || (row as any).content || ''),
                      moderationReason: String(
                        (row as any).moderation_reason || 'اشتباه مخالفة سياسة المحتوى'
                      ),
                      createdAt: (row as any).created_at || new Date().toISOString(),
                    });
                  }
                }
              } catch {}
            })
          );
        }
      }

      collected.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setRemotePendingItems(collected);
    } finally {
      setIsLoadingPending(false);
    }
  }, [isAdminConsoleOpen, currentUser?.id, supabaseConfig]);

  const loadSafetyStatuses = useCallback(async () => {
    if (!isAdminConsoleOpen) return;
    const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) return;

    const merged: Record<
      string,
      { media_violations_count: number; is_safety_flagged: boolean; safety_flagged_at: string | null }
    > = {};

    await Promise.all(
      (['profiles', 'eva_users'] as const).map(async (tableName) => {
        try {
          const { data, error } = await supabase
            .from(tableName)
            .select('*')
            .limit(500);
          if (!error && Array.isArray(data)) {
            for (const row of data as any[]) {
              const id = String(row.id || '');
              if (!id) continue;
              const prev = merged[id];
              const count = Math.max(Number(prev?.media_violations_count || 0), Number(row.media_violations_count || 0));
              const flagged = Boolean(prev?.is_safety_flagged || row.is_safety_flagged);
              const flaggedAt = row.safety_flagged_at || prev?.safety_flagged_at || null;
              merged[id] = {
                media_violations_count: count,
                is_safety_flagged: flagged,
                safety_flagged_at: flaggedAt,
              };
            }
          }
        } catch {}
      })
    );

    if (Object.keys(merged).length > 0) {
      setSafetyStatusByUserId(merged);
    }
  }, [isAdminConsoleOpen, supabaseConfig]);

  const handleResetSafetyViolations = useCallback(
    async (targetUserId: string) => {
      if (!targetUserId || !currentUser?.id) return;
      setResettingSafetyUserId(targetUserId);
      try {
        const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
        let succeeded = false;

        // 1. Primary: Secure SECURITY DEFINER RPC in Supabase
        if (supabase) {
          try {
            const { data, error } = await supabase.rpc('reset_user_safety_violations', {
              p_target_user_id: targetUserId,
            });
            if (!error && (data === null || (data as any)?.ok !== false)) {
              succeeded = true;
            }
          } catch {}
        }

        // 2. Fallback: Admin-verified backend endpoint
        if (!succeeded) {
          try {
            const res = await fetch('/api/supabase/safety/reset-violations', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                targetUserId,
                adminUserId: currentUser.id,
                url: supabaseConfig?.url,
                anonKey: supabaseConfig?.anonKey,
              }),
            });
            if (res.ok) {
              succeeded = true;
            }
          } catch {}
        }

        // 3. Last-resort direct Supabase table update (subject to RLS)
        if (!succeeded && supabase) {
          for (const tableName of ['profiles', 'eva_users'] as const) {
            try {
              const { error } = await supabase
                .from(tableName)
                .update({
                  media_violations_count: 0,
                  is_safety_flagged: false,
                  safety_flagged_at: null,
                })
                .eq('id', targetUserId);
              if (!error) succeeded = true;
            } catch {}
          }
        }

        if (!succeeded) {
          showToast('تعذر تصفير المخالفات، تأكد من صلاحيات المشرف');
          return;
        }

        setSafetyStatusByUserId((prev) => ({
          ...prev,
          [targetUserId]: {
            media_violations_count: 0,
            is_safety_flagged: false,
            safety_flagged_at: null,
          },
        }));

        setUsers((prev) =>
          prev.map((u) =>
            u.id === targetUserId
              ? {
                  ...u,
                  media_violations_count: 0,
                  is_safety_flagged: false,
                  safety_flagged_at: null,
                }
              : u
          )
        );

        try {
          window.dispatchEvent(
            new CustomEvent('eva_user_safety_updated', {
              detail: {
                userId: targetUserId,
                media_violations_count: 0,
                is_safety_flagged: false,
                safety_flagged_at: null,
              },
            })
          );
        } catch {}

        showToast('تم تصفير المخالفات وإزالة التحذير الأمني بنجاح');
      } finally {
        setResettingSafetyUserId(null);
      }
    },
    [currentUser?.id, supabaseConfig, setUsers, showToast]
  );

  useEffect(() => {
    if (isAdminConsoleOpen) {
      void loadPendingModerationItems();
      void loadSafetyStatuses();
    }
  }, [isAdminConsoleOpen, loadPendingModerationItems, loadSafetyStatuses]);

  useEffect(() => {
    const onSafetyUpdated = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!detail?.userId) return;
      setSafetyStatusByUserId((prev) => ({
        ...prev,
        [detail.userId]: {
          media_violations_count: Number(detail.media_violations_count ?? 0),
          is_safety_flagged: Boolean(detail.is_safety_flagged),
          safety_flagged_at: detail.safety_flagged_at ?? null,
        },
      }));
    };
    window.addEventListener('eva_user_safety_updated', onSafetyUpdated);
    return () => window.removeEventListener('eva_user_safety_updated', onSafetyUpdated);
  }, []);

  // Merge remote DB pending items with any local-state pending items for immediate responsiveness
  const pendingModerationItems = useMemo<PendingModerationItem[]>(() => {
    const map = new Map<string, PendingModerationItem>();
    for (const item of remotePendingItems) {
      map.set(`${item.targetType}:${item.id}`, item);
    }
    for (const p of posts || []) {
      if (!isPendingReviewItem(p)) continue;
      const key = `post:${p.id}`;
      if (!map.has(key)) {
        const mUrl = String(p.mediaUrl || (p as any).media_url || '');
        map.set(key, {
          id: String(p.id),
          targetType: 'post',
          authorId: String(p.authorId || p.author?.id || ''),
          authorName: p.author?.username || 'مستخدم',
          authorAvatar: p.author?.avatar || '',
          mediaUrl: mUrl,
          mediaType: p.mediaType === 'video' || /\.(mp4|mov|webm)(\?|#|$)/i.test(mUrl) ? 'video' : 'image',
          caption: p.content || '',
          moderationReason: p.moderationReason || p.moderation_reason || 'يحتاج مراجعة إدارية',
          createdAt: p.createdAt || new Date().toISOString(),
        });
      }
    }
    for (const r of reels || []) {
      if (!isPendingReviewItem(r)) continue;
      const key = `reel:${r.id}`;
      if (!map.has(key)) {
        map.set(key, {
          id: String(r.id),
          targetType: 'reel',
          authorId: String(r.authorId || r.author?.id || (r as any).user_id || ''),
          authorName: r.author?.username || (r as any).username || 'مستخدم',
          authorAvatar: r.author?.avatar || (r as any).user_avatar || '',
          mediaUrl: String(r.videoUrl || (r as any).video_url || ''),
          mediaType: 'video',
          caption: r.caption || '',
          moderationReason: r.moderationReason || r.moderation_reason || 'يحتاج مراجعة إدارية',
          createdAt: r.createdAt || new Date().toISOString(),
        });
      }
    }
    for (const s of stories || []) {
      if (!isPendingReviewItem(s)) continue;
      const key = `story:${s.id}`;
      if (!map.has(key)) {
        const mUrl = String(s.mediaUrl || (s as any).media_url || '');
        map.set(key, {
          id: String(s.id),
          targetType: 'story',
          authorId: String(s.authorId || s.author?.id || (s as any).user_id || ''),
          authorName: s.author?.username || (s as any).user_name || 'مستخدم',
          authorAvatar: s.author?.avatar || (s as any).user_avatar || '',
          mediaUrl: mUrl,
          mediaType:
            (s as any).mediaType === 'video' ||
            (s as any).media_type === 'video' ||
            (s as any).is_video === true ||
            /\.(mp4|mov|webm)(\?|#|$)/i.test(mUrl)
              ? 'video'
              : 'image',
          caption: s.caption || '',
          moderationReason: s.moderationReason || s.moderation_reason || 'يحتاج مراجعة إدارية',
          createdAt: s.createdAt || new Date().toISOString(),
        });
      }
    }

    const q = search.trim().toLowerCase();
    return Array.from(map.values())
      .filter((item) => {
        if (!q) return true;
        return (
          item.authorName.toLowerCase().includes(q) ||
          item.caption.toLowerCase().includes(q) ||
          item.moderationReason.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [remotePendingItems, posts, reels, stories, search]);

  const handleApprovePending = async (item: PendingModerationItem) => {
    const key = `${item.targetType}:${item.id}`;
    setProcessingPendingId(key);
    try {
      let updatedServer = false;
      try {
        const res = await fetch('/api/supabase/moderation/approve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemId: item.id,
            targetType: item.targetType,
            adminUserId: currentUser?.id,
            url: supabaseConfig?.url,
            anonKey: supabaseConfig?.anonKey,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          updatedServer = Boolean(data?.success);
        }
      } catch {}

      if (!updatedServer) {
        const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
        if (supabase) {
          const tables =
            item.targetType === 'post'
              ? ['eva_posts', 'posts']
              : item.targetType === 'reel'
                ? ['eva_reels', 'reels']
                : ['eva_stories', 'stories'];
          await Promise.allSettled(
            tables.map((t) =>
              supabase
                .from(t)
                .update({ moderation_status: 'approved', moderation_reason: null })
                .eq('id', item.id)
            )
          );
        }
      }

      if (item.targetType === 'post') {
        setPosts((prev) =>
          prev.map((p) =>
            String(p.id) === item.id
              ? { ...p, moderationStatus: 'approved', moderation_status: 'approved', moderationReason: undefined, moderation_reason: undefined }
              : p
          )
        );
      } else if (item.targetType === 'reel') {
        setReels((prev) =>
          prev.map((r) =>
            String(r.id) === item.id
              ? { ...r, moderationStatus: 'approved', moderation_status: 'approved', moderationReason: undefined, moderation_reason: undefined }
              : r
          )
        );
      } else if (item.targetType === 'story') {
        void refreshAllStories();
      }

      setRemotePendingItems((prev) =>
        prev.filter((x) => !(x.id === item.id && x.targetType === item.targetType))
      );
      showToast('تم قبول المحتوى ونشره للعامة بنجاح', undefined, 'success');
    } catch (err: any) {
      showToast('تعذر قبول المحتوى', err?.message, 'error');
    } finally {
      setProcessingPendingId(null);
    }
  };

  const handleRejectDeletePending = async (item: PendingModerationItem) => {
    const key = `${item.targetType}:${item.id}`;
    setProcessingPendingId(key);
    try {
      let deletedServer = false;
      try {
        const res = await fetch('/api/supabase/moderation/reject-delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemId: item.id,
            targetType: item.targetType,
            mediaUrl: item.mediaUrl,
            adminUserId: currentUser?.id,
            url: supabaseConfig?.url,
            anonKey: supabaseConfig?.anonKey,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          deletedServer = Boolean(data?.success);
        }
      } catch {}

      if (!deletedServer) {
        const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
        if (supabase) {
          const tables =
            item.targetType === 'post'
              ? ['eva_posts', 'posts']
              : item.targetType === 'reel'
                ? ['eva_reels', 'reels']
                : ['eva_stories', 'stories'];
          await Promise.allSettled(
            tables.map((t) => supabase.from(t).delete().eq('id', item.id))
          );

          const storageRef = extractSupabaseStorageRef(item.mediaUrl);
          if (storageRef) {
            try {
              await supabase.storage.from(storageRef.bucket).remove([storageRef.path]);
            } catch {}
          }
        }
      }

      if (item.targetType === 'post') {
        setPosts((prev) => prev.filter((p) => String(p.id) !== item.id));
      } else if (item.targetType === 'reel') {
        setReels((prev) => prev.filter((r) => String(r.id) !== item.id));
      } else if (item.targetType === 'story') {
        void refreshAllStories();
      }

      setRemotePendingItems((prev) =>
        prev.filter((x) => !(x.id === item.id && x.targetType === item.targetType))
      );
      showToast('تم رفض المحتوى وحذفه نهائياً مع ملف التخزين', undefined, 'success');
    } catch (err: any) {
      showToast('تعذر حذف المحتوى', err?.message, 'error');
    } finally {
      setProcessingPendingId(null);
    }
  };

  if (!isAdminConsoleOpen) return null;

  const filteredUsers = users.filter(
    (u) =>
      u.username.toLowerCase().includes(search.toLowerCase()) ||
      u.handle.toLowerCase().includes(search.toLowerCase())
  );

  const filteredPosts = posts.filter(
    (p) =>
      p.content.toLowerCase().includes(search.toLowerCase()) ||
      p.author.username.toLowerCase().includes(search.toLowerCase())
  );

  const openPublicReportsCount = publicReports.filter((r) => String(r.status || 'open') === 'open').length;
  const pendingReports = reports.filter((r) => r.status === 'pending');
  const totalOpenReportsCount = openPublicReportsCount + pendingReports.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
      <div className="w-full max-w-4xl h-[90vh] glass-card rounded-3xl p-5 sm:p-6 border border-violet-500/30 bg-[#0C0B1B] shadow-2xl flex flex-col justify-between animate-in zoom-in-95 duration-150 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-violet-500/20 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-violet-900/70 border border-violet-500/40 flex items-center justify-center text-pink-300">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <span>لوحة تحكم وإشراف EVA</span>
                <span className="text-[10px] font-mono text-violet-300 bg-violet-950/80 px-2 py-0.5 rounded border border-violet-500/30">
                  {currentUser?.role === 'admin' ? 'مدير عام' : 'مشرف'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">تنفيذ فوري لعمليات الحذف والحظر وتعديل النقاط في Supabase</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsAdminConsoleOpen(false)}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-violet-500/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Controls & Search */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 py-3 border-b border-violet-500/15 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              {
                id: 'pending_review',
                label: `قيد المراجعة (${pendingModerationItems.length})`,
                icon: Clock,
                alert: pendingModerationItems.length > 0,
              },
              { id: 'members', label: `الأعضاء (${users.length})`, icon: Users },
              { id: 'posts', label: `المنشورات (${posts.length})`, icon: FileText },
              { id: 'reports', label: `البلاغات (${totalOpenReportsCount})`, icon: AlertTriangle, alert: totalOpenReportsCount > 0 },
              { id: 'audit', label: 'سجل العمليات', icon: History },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? 'gradient-neon text-white shadow-md'
                      : tab.alert
                      ? 'bg-amber-500/10 text-amber-200 border border-amber-500/30 hover:bg-amber-500/15'
                      : 'bg-[#100E22] text-slate-400 hover:text-slate-200 border border-violet-500/15'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث سريع..."
              className="w-full sm:w-48 bg-[#090814] border border-violet-500/20 focus:border-violet-500/50 rounded-xl ps-8 pe-3 py-1.5 text-xs text-white focus:outline-none placeholder:text-slate-600"
            />
            <Search className="w-3.5 h-3.5 text-violet-400 absolute start-2.5 top-2.5" />
          </div>
        </div>

        {/* Tab Content Area */}
        <div className="flex-1 overflow-y-auto py-3 space-y-3">
          {/* 0. Pending AI Visual Moderation Queue ("قيد المراجعة") */}
          {activeTab === 'pending_review' && (
            <div className="space-y-3" dir="rtl">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2 text-xs text-amber-200/90">
                  <Clock className="w-4 h-4 text-amber-400" />
                  <span>المحتوى المُحوّل للمراجعة الإدارية (مخفي عن العامة حتى القبول)</span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadPendingModerationItems()}
                  disabled={isLoadingPending}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#100E22] hover:bg-[#171430] border border-violet-500/20 text-xs text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingPending ? 'animate-spin' : ''}`} />
                  <span>تحديث</span>
                </button>
              </div>

              {isLoadingPending && pendingModerationItems.length === 0 ? (
                <div className="p-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin text-violet-400" />
                  <span>جارٍ تحميل قائمة المراجعة...</span>
                </div>
              ) : pendingModerationItems.length === 0 ? (
                <div className="p-10 rounded-2xl bg-[#100E22]/70 border border-violet-500/15 text-center space-y-1.5">
                  <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto" />
                  <p className="text-sm font-semibold text-white">لا يوجد محتوى قيد المراجعة حالياً</p>
                  <p className="text-xs text-slate-400">
                    كل الوسائط المشتبه بها ستظهر هنا لمعاينتها واتخاذ القرار المناسب.
                  </p>
                </div>
              ) : (
                pendingModerationItems.map((item) => {
                  const key = `${item.targetType}:${item.id}`;
                  const isBusy = processingPendingId === key;
                  const typeLabel =
                    item.targetType === 'reel'
                      ? 'Bishot'
                      : item.targetType === 'story'
                        ? 'ستوري'
                        : 'منشور';

                  return (
                    <div
                      key={key}
                      className="p-3.5 rounded-2xl bg-[#110F22] border border-amber-500/25 flex flex-col sm:flex-row gap-3.5"
                    >
                      {/* Media Preview */}
                      <div className="w-full sm:w-40 h-44 sm:h-32 rounded-xl overflow-hidden bg-black/60 border border-white/10 shrink-0 relative flex items-center justify-center">
                        {item.mediaUrl ? (
                          item.mediaType === 'video' ? (
                            <video
                              src={item.mediaUrl}
                              controls
                              muted
                              playsInline
                              preload="metadata"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <img
                              src={item.mediaUrl}
                              alt="معاينة المحتوى"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          )
                        ) : (
                          <span className="text-xs text-slate-500">بدون معاينة</span>
                        )}
                        <span className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black/75 border border-white/10 text-[10px] font-semibold text-white">
                          {item.mediaType === 'video' ? (
                            <Film className="w-3 h-3 text-fuchsia-300" />
                          ) : (
                            <ImageIcon className="w-3 h-3 text-sky-300" />
                          )}
                          <span>{typeLabel}</span>
                        </span>
                      </div>

                      {/* Details + Moderation Reason + Actions */}
                      <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <UserAvatar
                                name={item.authorName}
                                avatarUrl={item.authorAvatar}
                                size="sm"
                              />
                              <span className="text-xs font-bold text-white truncate">
                                {item.authorName}
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {new Date(item.createdAt).toLocaleString('ar-EG', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </span>
                          </div>

                          {item.caption && (
                            <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                              {item.caption}
                            </p>
                          )}

                          <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-200/90 text-[11.5px] flex items-start gap-2">
                            <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                            <span>
                              <strong className="font-semibold text-rose-200">سبب الاشتباه: </strong>
                              {item.moderationReason}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApprovePending(item)}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            <span>قبول ونشر</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRejectDeletePending(item)}
                            className="px-3.5 py-2 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                            )}
                            <span>رفض وحذف نهائي</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* 1. Members Management Tab */}
          {activeTab === 'members' && (
            <div className="space-y-2.5">
              {filteredUsers.map((u) => {
                const isBanned = u.is_banned || u.status === 'banned';
                const liveSafety = safetyStatusByUserId[u.id];
                const violationsCount =
                  liveSafety !== undefined
                    ? liveSafety.media_violations_count
                    : Number(u.media_violations_count ?? 0);
                const isSafetyFlagged =
                  liveSafety !== undefined
                    ? liveSafety.is_safety_flagged
                    : Boolean(u.is_safety_flagged);
                const isResettingThisUser = resettingSafetyUserId === u.id;

                return (
                  <div
                    key={u.id}
                    className={`p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                      isBanned
                        ? 'bg-rose-950/20 border-rose-900/50'
                        : isSafetyFlagged
                          ? 'bg-[#160a0f] border-rose-500/30 hover:border-rose-500/45'
                          : 'bg-[#100E22] border-violet-500/15 hover:border-violet-500/30'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        name={u.username}
                        avatarUrl={u.avatar}
                        size="md"
                        level={u.level}
                        isVip={u.isVip}
                        isVerified={u.isVerified}
                        role={u.role}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-white">{u.username}</span>
                          <span className="text-[10px] text-slate-400 font-mono">{u.handle}</span>
                          {isBanned && (
                            <span className="text-[9px] bg-rose-950 text-rose-300 font-bold px-1.5 py-0.5 rounded border border-rose-600/50">
                              محظور
                            </span>
                          )}
                          {isSafetyFlagged && (
                            <span className="inline-flex items-center gap-1 text-[10px] bg-rose-500/15 text-rose-300 font-bold px-1.5 py-0.5 rounded border border-rose-500/30">
                              <ShieldAlert className="w-3 h-3 text-rose-400" />
                              <span>تحذير أمني ({violationsCount} مخالفات)</span>
                            </span>
                          )}
                          {!isSafetyFlagged && violationsCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] bg-amber-500/15 text-amber-300 font-semibold px-1.5 py-0.5 rounded border border-amber-500/30">
                              <AlertTriangle className="w-3 h-3 text-amber-400" />
                              <span>{violationsCount} مخالفات بصرية</span>
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          المستوى: <span className="text-violet-300 font-bold font-mono">LV{u.level}</span> ({u.xp} XP) · الرتبة: {u.role}
                        </div>
                      </div>
                    </div>

                    {/* Actions: Reset Safety / Ban / Unban / XP Adjust */}
                    <div className="flex items-center gap-2 flex-wrap">
                      {(isSafetyFlagged || violationsCount > 0) && (
                        <button
                          type="button"
                          disabled={isResettingThisUser}
                          onClick={() => void handleResetSafetyViolations(u.id)}
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-500/35 text-emerald-200 text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                          title="تصفير عداد المخالفات البصرية وإزالة التحذير الأمني عن هذا الحساب"
                        >
                          {isResettingThisUser ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-300" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          <span>تصفير المخالفات وإزالة التحذير</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          const delta = prompt('أدخل قيمة النقاط المراد إضافتها أو خصمها (مثال: 100 أو -50):', '100');
                          if (delta && !isNaN(Number(delta))) {
                            updateUserXp(u.id, Number(delta), 'تعديل نقاط المشرف');
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-violet-950/60 hover:bg-violet-900 border border-violet-500/30 text-violet-200 text-xs font-semibold flex items-center gap-1"
                        title="تعديل نقاط الخبرة XP"
                      >
                        <Zap className="w-3.5 h-3.5 text-amber-400" />
                        <span>تعديل XP</span>
                      </button>

                      {isBanned ? (
                        <button
                          type="button"
                          onClick={() => unbanUser(u.id)}
                          className="px-3 py-1.5 rounded-xl bg-emerald-950/60 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>فك الحظر</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={u.role === 'admin' && currentUser?.role !== 'admin'}
                          onClick={() => {
                            const reason = prompt('سبب الحظر (سيتم حفظه في سجل التدقيق):', 'مخالفة شروط مجتمع EVA');
                            if (reason) {
                              banUser(u.id, reason, 'permanent');
                            }
                          }}
                          className="px-3 py-1.5 rounded-xl bg-rose-950/60 hover:bg-rose-900 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-1 disabled:opacity-40"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>حظر العضو</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 2. Posts Moderation Tab */}
          {activeTab === 'posts' && (
            <div className="space-y-2.5">
              {filteredPosts.map((p) => (
                <div
                  key={p.id}
                  className="p-3 rounded-2xl bg-[#100E22] border border-violet-500/15 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <UserAvatar
                      name={p.author.username}
                      avatarUrl={p.author.avatar}
                      size="sm"
                      level={p.author.level}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">{p.author.username}</span>
                        <span className="text-[10px] text-slate-400 font-mono">{p.author.handle}</span>
                        <span className="text-[10px] text-slate-500">· {new Date(p.createdAt).toLocaleDateString()}</span>
                      </div>
                      <p className="text-xs text-slate-200 mt-1 line-clamp-2 leading-snug">{p.content}</p>
                      <div className="flex items-center gap-3 text-[10px] text-slate-400 mt-2">
                        <span>❤️ {p.likesCount} إعجاب</span>
                        <span>💬 {p.commentsCount} تعليق</span>
                      </div>
                    </div>
                  </div>

                  {confirmDeletePostId === p.id ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeletePostId(null);
                          void deletePost(p.id, 'حذف إداري من لوحة التحكم');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
                      >
                        تأكيد الحذف
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePostId(null)}
                        className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-300 text-xs cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePostId(p.id)}
                      className="px-3 py-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                      <span>حذف فوري</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* 3. Reports Queue Tab (public.reports + legacy eva_reports) */}
          {activeTab === 'reports' && (
            <div className="space-y-3" dir="rtl">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs text-slate-400">
                  بلاغات المنشورات و Bishot الواردة من المستخدمين
                </span>
                <button
                  type="button"
                  onClick={() => void loadPublicReports()}
                  disabled={isLoadingPublicReports}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#100E22] hover:bg-[#171430] border border-violet-500/20 text-xs text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingPublicReports ? 'animate-spin' : ''}`} />
                  <span>تحديث</span>
                </button>
              </div>

              {publicReports.map((r) => {
                const isOpenStatus = String(r.status || 'open') === 'open';
                const isBusy = processingReportId === String(r.id);
                const mediaUrl = String(r.media_url || '').trim();
                const isVideoMedia =
                  r.target_type === 'reel' ||
                  /\.(mp4|webm|mov|ogg)(\?|$)/i.test(mediaUrl) ||
                  mediaUrl.includes('/video/upload/');
                return (
                  <div
                    key={`pub-${r.id}`}
                    className={`p-3.5 rounded-2xl border space-y-2.5 ${
                      isOpenStatus
                        ? 'bg-rose-950/20 border-rose-800/60'
                        : 'bg-[#100E22] border-violet-500/15 opacity-70'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row gap-3">
                      {mediaUrl && (
                        <div className="w-full sm:w-32 h-36 sm:h-28 rounded-xl overflow-hidden bg-black/70 border border-white/10 shrink-0 flex items-center justify-center">
                          {isVideoMedia ? (
                            <video
                              src={mediaUrl}
                              controls
                              playsInline
                              muted
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <img
                              src={mediaUrl}
                              alt="الوسائط المُبلّغ عنها"
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>
                      )}

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                            <span className="text-xs font-bold text-white">
                              {r.target_type === 'reel' ? 'بلاغ على Bishot' : 'بلاغ على منشور'}
                            </span>
                            <span className="text-[10px] bg-rose-950 text-rose-200 px-2 py-0.5 rounded-md border border-rose-500/40">
                              {r.reason}
                            </span>
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-md border ${
                                isOpenStatus
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              }`}
                            >
                              {isOpenStatus ? 'مفتوح' : 'تمت المعالجة'}
                            </span>
                          </div>
                          {r.created_at && (
                            <span className="text-[10px] text-slate-400">
                              {new Date(r.created_at).toLocaleDateString('ar-EG')}
                            </span>
                          )}
                        </div>

                        <div className="text-[11px] text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>
                            المُبلّغ: <strong className="text-white">@{r.reporter_username || 'مستخدم'}</strong>
                          </span>
                          <span>
                            صاحب المحتوى: <strong className="text-rose-300">@{r.target_username || 'مستخدم'}</strong>
                          </span>
                        </div>

                        {r.caption_snapshot && (
                          <p className="text-xs text-slate-200 bg-black/35 p-2 rounded-xl border border-white/5 line-clamp-2">
                            {r.caption_snapshot}
                          </p>
                        )}

                        {r.details && (
                          <p className="text-[11px] text-amber-200/90 bg-amber-950/25 p-2 rounded-xl border border-amber-500/20">
                            ملاحظة المُبلّغ: {r.details}
                          </p>
                        )}
                      </div>
                    </div>

                    {isOpenStatus && (
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handlePublicReportAction(r, 'dismiss')}
                          className="px-3 py-1.5 rounded-xl text-slate-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] text-xs cursor-pointer disabled:opacity-50"
                        >
                          تجاهل وإغلاق
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handlePublicReportAction(r, 'delete_content')}
                          className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          <span>حذف المحتوى نهائياً</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {reports.length > 0 ? (
                reports.map((r) => (
                  <div
                    key={r.id}
                    className={`p-3.5 rounded-2xl border space-y-2.5 ${
                      r.status === 'pending'
                        ? 'bg-rose-950/20 border-rose-900/60'
                        : 'bg-[#100E22] border-violet-500/15 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-400" />
                        <span className="text-xs font-bold text-white">{r.targetSummary}</span>
                        <span className="text-[10px] bg-rose-950 text-rose-300 px-2 py-0.2 rounded border border-rose-600/40">
                          {r.category}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400">{new Date(r.createdAt).toLocaleDateString()}</span>
                    </div>

                    <p className="text-xs text-slate-300 bg-black/30 p-2.5 rounded-xl border border-white/5">
                      السبب: {r.reason}
                    </p>

                    {r.status === 'pending' && (
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => resolveReport(r.id, 'dismiss', 'تم فحص المحتوى ولا توجد مخالفة')}
                          className="px-3 py-1 rounded-xl text-slate-400 hover:text-white text-xs"
                        >
                          تجاهل البلاغ
                        </button>
                        {r.targetType === 'post' && (
                          <button
                            type="button"
                            onClick={() => resolveReport(r.id, 'delete_post', 'تم حذف المنشور المخالف')}
                            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-sm"
                          >
                            حذف المنشور
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => resolveReport(r.id, 'ban_user', 'تم حظر المستخدم لمخالفته شروط المنصة')}
                          className="px-3 py-1.5 rounded-xl bg-rose-950 border border-rose-500 text-rose-200 text-xs font-bold"
                        >
                          حظر المستخدم
                        </button>
                      </div>
                    )}
                  </div>
                ))
              ) : publicReports.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  لا توجد بلاغات مسجلة حالياً ✓
                </div>
              ) : null}
            </div>
          )}

          {/* 4. Audit Logs Tab */}
          {activeTab === 'audit' && (
            <div className="space-y-2">
              {auditLogs.map((l) => (
                <div
                  key={l.id}
                  className="p-3 rounded-xl bg-[#0E0C1E] border border-violet-500/15 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <span className="font-bold text-violet-300">{l.adminName}</span>{' '}
                    <span className="text-slate-300">{l.details}</span>
                    <div className="text-[10px] text-slate-500 mt-1 font-mono">{l.target}</div>
                  </div>
                  <span className="text-[9px] text-slate-500 shrink-0">
                    {new Date(l.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
