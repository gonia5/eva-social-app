import React, { useState } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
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
} from 'lucide-react';

export const AdminConsole: React.FC = () => {
  const {
    isAdminConsoleOpen,
    setIsAdminConsoleOpen,
    currentUser,
    users,
    posts,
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

  const [activeTab, setActiveTab] = useState<'members' | 'posts' | 'reports' | 'audit'>('members');
  const [search, setSearch] = useState('');
  const [selectedUserForXp, setSelectedUserForXp] = useState<string | null>(null);
  const [xpDelta, setXpDelta] = useState<number>(100);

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

  const pendingReports = reports.filter((r) => r.status === 'pending');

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
              { id: 'members', label: `الأعضاء (${users.length})`, icon: Users },
              { id: 'posts', label: `المنشورات (${posts.length})`, icon: FileText },
              { id: 'reports', label: `البلاغات (${pendingReports.length})`, icon: AlertTriangle, alert: pendingReports.length > 0 },
              { id: 'audit', label: 'سجل العمليات', icon: History },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                    isActive
                      ? 'gradient-neon text-white shadow-md'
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
          {/* 1. Members Management Tab */}
          {activeTab === 'members' && (
            <div className="space-y-2.5">
              {filteredUsers.map((u) => {
                const isBanned = u.is_banned || u.status === 'banned';
                return (
                  <div
                    key={u.id}
                    className={`p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                      isBanned
                        ? 'bg-rose-950/20 border-rose-900/50'
                        : 'bg-[#100E22] border-violet-500/15 hover:border-violet-500/30'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <UserAvatar
                        name={u.username}
                        avatarUrl={u.avatar}
                        size="md"
                        level={u.level}
                        isVip={u.isVip}
                        isVerified={u.isVerified}
                        role={u.role}
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white">{u.username}</span>
                          <span className="text-[10px] text-slate-400 font-mono">{u.handle}</span>
                          {isBanned && (
                            <span className="text-[9px] bg-rose-950 text-rose-300 font-bold px-1.5 py-0.2 rounded border border-rose-600/50">
                              محظور
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          المستوى: <span className="text-violet-300 font-bold font-mono">LV{u.level}</span> ({u.xp} XP) · الرتبة: {u.role}
                        </div>
                      </div>
                    </div>

                    {/* Actions: Ban / Unban / XP Adjust */}
                    <div className="flex items-center gap-2">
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

                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`حذف منشور ${p.author.username} نهائياً من قاعدة البيانات؟`)) {
                        deletePost(p.id, 'حذف إداري من لوحة التحكم');
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-1 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                    <span>حذف فوري</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* 3. Reports Queue Tab */}
          {activeTab === 'reports' && (
            <div className="space-y-2.5">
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
              ) : (
                <div className="p-8 text-center text-xs text-slate-400">
                  لا توجد بلاغات مسجلة حالياً ✓
                </div>
              )}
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
