import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Copy,
  Cpu,
  Database,
  ExternalLink,
  Film,
  FlaskConical,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Link2,
  Loader2,
  LogOut,
  MessageSquare,
  Radio,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Trophy,
  UserCheck,
  Wifi,
  Wrench,
  XCircle,
  Zap,
} from 'lucide-react';
import { useEva } from '../context/EvaContext';
import { useAuth } from '../context/AuthContext';
import {
  getSupabaseClient,
  saveStoredSessionUser,
  supabase as defaultSupabase,
} from '../lib/supabase';
import { getLevelInfo } from '../lib/feedAlgorithm';
import {
  getLastBishoSearchSource,
  searchBishoVideos,
} from '../services/bishoCinemaSearch';
import { moderateImage } from '../lib/imageModeration';
import { GeminiImageModerationResult } from '../services/geminiFailoverService';
import { LevelBadge } from './LevelBadge';
import {
  BISHO_DEV_LIVE_TOAST_EVENT,
  BISHO_WATCH_XP_UPDATED_EVENT,
  DEV_QA_EMAIL,
  DevQaErrorEntry,
  DevQaLogCategory,
  checkIsDevAccount,
  clearDevQaErrorLogs,
  devLogger,
  getDevQaErrorLogs,
  getLiveErrorToastEnabled,
  getQaMockWatcherEnabled,
  initDevQaErrorCapture,
  setLiveErrorToastEnabled,
  setQaMockWatcherEnabled,
  subscribeDevQaErrorLogs,
} from '../lib/devQaSandbox';

export interface DevLabPageProps {
  onClose?: () => void;
  initialTab?: TabKey;
}

type TabKey = 'diagnostics' | 'simulation' | 'logs';
type LogFilterKey = 'all' | DevQaLogCategory;

type DiagnosticStatus = 'idle' | 'running' | 'ok' | 'error';

interface DiagnosticItem {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  status: DiagnosticStatus;
  latencyMs: number | null;
  detail: string;
  diagnosis?: string;
  technicalError?: string;
}

interface DeliveryTestMember {
  id: string;
  username: string;
  displayName: string;
  handle: string;
  avatarUrl: string;
  isSelf?: boolean;
}

interface DeliveryTestResult {
  status: 'idle' | 'running' | 'success' | 'error';
  dbLatencyMs: number | null;
  realtimeLatencyMs: number | null;
  realtimeTimedOut: boolean;
  insertedMessageId: string | null;
  insertedTable: 'eva_messages' | 'messages' | null;
  isDeleted?: boolean;
  isDeleting?: boolean;
  error?: {
    code?: string;
    title: string;
    diagnosis: string;
    rawMessage: string;
  };
}

function mapMessageInsertErrorToDiagnosis(error: any): { title: string; diagnosis: string; code?: string } {
  const code = String(error?.code || '');
  const message = String(error?.message || error || '');

  if (code === '42501' || /permission|policy|rls|not allowed/i.test(message)) {
    return {
      code,
      title: 'صلاحيات غير كافية (RLS Policy)',
      diagnosis: 'مشكلة صلاحيات قاعدة البيانات (RLS Policy: غير مسموح بالكتابة على جدول الرسائل). يرجى مراجعة سياسات الأمان في Supabase لتمكين INSERT للمستخدمين المصادقين.',
    };
  }

  if (code === '23503' || /foreign key|violates foreign key/i.test(message)) {
    return {
      code,
      title: 'مستخدم غير موجود (Foreign Key Constraint)',
      diagnosis: 'معرف المستلم أو المرسل غير موجود في جدول المستخدمين/المصادقة.',
    };
  }

  if (code === '42P01' || /does not exist|relation.*does not exist/i.test(message)) {
    return {
      code,
      title: 'جدول غير موجود (Table Not Found)',
      diagnosis: 'جدول الرسائل (eva_messages / messages) غير موجود في قاعدة بيانات Supabase.',
    };
  }

  if (/network|fetch|failed to fetch|offline/i.test(message)) {
    return {
      code,
      title: 'خطأ في الشبكة أو الاتصال (Network Error)',
      diagnosis: 'تعذر الاتصال بخادم Supabase. تحقق من اتصال الإنترنت أو إعدادات CORS/DNS.',
    };
  }

  if (/profanity|offensive|banned/i.test(message)) {
    return {
      code,
      title: 'حظر محتوى مخالف (Content Trigger)',
      diagnosis: 'تم رفض الرسالة بواسطة مدقق المحتوى في قاعدة البيانات.',
    };
  }

  return {
    code,
    title: 'فشل إدراج الرسالة',
    diagnosis: message || 'حدث خطأ غير متوقع أثناء إرسال الرسالة إلى قاعدة البيانات.',
  };
}

export const DevLabPage: React.FC<DevLabPageProps> = ({
  onClose,
  initialTab = 'diagnostics',
}) => {
  const {
    currentUser,
    session: evaSession,
    setCurrentUser,
    setUsers,
    setProfilesMap,
    supabaseConfig,
    showToast,
    closeDevLab,
  } = useEva();
  const { session: authSession } = useAuth();

  // STRICT ACCOUNT GATE: inspects all user & session fields
  const realAuthSession = authSession || evaSession;
  const isDevAccount = checkIsDevAccount(currentUser, realAuthSession);

  // Active Tab: diagnostics | simulation | logs
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);
  const [linkCopied, setLinkCopied] = useState(false);
  const [reportCopied, setReportCopied] = useState(false);
  const [logsCopied, setLogsCopied] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Close DevLab and cleanly strip ?devlab=1 from URL
  const handleReturnToApp = useCallback(() => {
    if (typeof window !== 'undefined') {
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {}
    }
    if (onClose) {
      onClose();
    } else {
      closeDevLab();
    }
  }, [onClose, closeDevLab]);

  // Copy standalone ?devlab=1 URL
  const handleCopyDevLabUrl = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const devLabUrl = `${window.location.origin}${window.location.pathname}?devlab=1`;
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(devLabUrl);
        copied = true;
      }
    } catch {}

    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = devLabUrl;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {}
    }

    if (copied) {
      setLinkCopied(true);
      showToast('تم نسخ رابط المختبر بنجاح 🔗', undefined, 'success');
      window.setTimeout(() => setLinkCopied(false), 1800);
    } else {
      showToast('تعذر نسخ الرابط، انسخه يدوياً', devLabUrl, 'error');
    }
  }, [showToast]);

  // Ensure error capture listener is active
  useEffect(() => {
    if (!isDevAccount) return;
    initDevQaErrorCapture();
  }, [isDevAccount]);

  // ---------------------------------------------------------------------------
  // 1. Diagnostic Checks (5 Deep Real Checks)
  // ---------------------------------------------------------------------------
  const [isRunningDiagnostics, setIsRunningDiagnostics] = useState(false);
  const [hasRunDiagnostics, setHasRunDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticItem[]>([
    {
      id: 'db_auth',
      title: 'قاعدة البيانات والجلسة',
      subtitle: 'Supabase DB & Auth Session',
      icon: Database,
      status: 'idle',
      latencyMs: null,
      detail: 'جاهز للفحص',
    },
    {
      id: 'realtime',
      title: 'الاتصال اللحظي',
      subtitle: 'Realtime WebSocket (Presence & Chat)',
      icon: Radio,
      status: 'idle',
      latencyMs: null,
      detail: 'جاهز للفحص',
    },
    {
      id: 'storage',
      title: 'التخزين والوسائط',
      subtitle: 'Supabase Storage Buckets',
      icon: HardDrive,
      status: 'idle',
      latencyMs: null,
      detail: 'جاهز للفحص',
    },
    {
      id: 'cinema',
      title: 'محرك سينما вιѕнσ',
      subtitle: 'YouTube Data API & Mirror Resolver',
      icon: Clapperboard,
      status: 'idle',
      latencyMs: null,
      detail: 'جاهز للفحص',
    },
    {
      id: 'gemini',
      title: 'فحص الذكاء الاصطناعي',
      subtitle: 'Gemini API Key & Model Route',
      icon: Sparkles,
      status: 'idle',
      latencyMs: null,
      detail: 'جاهز للفحص',
    },
  ]);

  const updateDiagItem = (id: string, patch: Partial<DiagnosticItem>) => {
    setDiagnostics((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const runFullDiagnostics = useCallback(async () => {
    if (!isDevAccount || isRunningDiagnostics) return;
    setIsRunningDiagnostics(true);
    setHasRunDiagnostics(true);

    // Set all to running
    setDiagnostics((prev) =>
      prev.map((item) => ({
        ...item,
        status: 'running',
        latencyMs: null,
        detail: 'جاري الفحص...',
        diagnosis: undefined,
        technicalError: undefined,
      }))
    );

    const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();

    // 1. Database & Auth Session Check
    const checkDbAuth = async () => {
      const start = performance.now();
      try {
        if (!client) {
          throw new Error('Supabase client unavailable');
        }
        const [sessionRes, queryRes] = await Promise.all([
          client.auth.getSession(),
          client.from('profiles').select('id').limit(1),
        ]);
        const latency = Math.round(performance.now() - start);

        if (queryRes.error) {
          const errMsg = queryRes.error.message || 'فشل الاستعلام';
          const code = (queryRes.error as any).code || '';
          let diag = 'فشل قراءة البيانات من جدول profiles في Supabase.';
          if (/JWT|token|auth/i.test(errMsg) || code === '401') {
            diag = 'رمز الجلسة غير صالح أو منتهي الصلاحية، يرجى إعادة تسجيل الدخول.';
          } else if (/policy|permission|denied|RLS/i.test(errMsg) || code === '42501') {
            diag = 'سياسة أمان الصفوف (RLS) تمنع قراءة البيانات من هذا المفتاح.';
          } else if (/fetch|network|connection/i.test(errMsg)) {
            diag = 'تعذر الوصول لخادم Supabase، تحقق من اتصال الإنترنت أو إعدادات الشبكة.';
          }
          updateDiagItem('db_auth', {
            status: 'error',
            latencyMs: latency,
            detail: errMsg,
            diagnosis: diag,
            technicalError: `${code ? `[Code: ${code}] ` : ''}${errMsg}`,
          });
          return;
        }

        const authedEmail = sessionRes.data?.session?.user?.email;
        const rowCount = Array.isArray(queryRes.data) ? queryRes.data.length : 0;
        updateDiagItem('db_auth', {
          status: 'ok',
          latencyMs: latency,
          detail: authedEmail
            ? `متصل ومستجيب (${rowCount} صف مستعلم · Auth نشط: ${authedEmail})`
            : `متصل ومستجيب (${rowCount} صف مستعلم)`,
        });
      } catch (err: any) {
        updateDiagItem('db_auth', {
          status: 'error',
          latencyMs: Math.round(performance.now() - start),
          detail: err?.message || 'فشل الاتصال بقاعدة البيانات',
          diagnosis: 'تعذر الاتصال بـ Supabase تماماً. تأكد من صحة رابط المشروع VITE_SUPABASE_URL.',
          technicalError: String(err?.message || err),
        });
      }
    };

    // 2. Realtime WebSocket Check
    const checkRealtime = async () => {
      const start = performance.now();
      try {
        if (!client) {
          throw new Error('Supabase client unavailable');
        }
        const rt: any = (client as any).realtime;
        const channels = typeof client.getChannels === 'function' ? client.getChannels() : [];
        const connState =
          typeof rt?.connectionState === 'function' ? String(rt.connectionState()) : '';
        const alreadyOpen =
          (typeof rt?.isConnected === 'function' && rt.isConnected()) ||
          connState === 'open';

        if (alreadyOpen) {
          updateDiagItem('realtime', {
            status: 'ok',
            latencyMs: Math.max(1, Math.round(performance.now() - start)),
            detail: `WebSocket متصل ونشط (${channels.length} قناة مفتوحة)`,
          });
          return;
        }

        const probeResult = await new Promise<{ ok: boolean; status: string }>((resolve) => {
          let settled = false;
          const probeChannel = client.channel(`bisho-qa-health-${Date.now()}`);
          const finish = (ok: boolean, status: string) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            try {
              void client.removeChannel(probeChannel);
            } catch {}
            resolve({ ok, status });
          };
          const timer = window.setTimeout(() => finish(false, 'TIMEOUT'), 5500);
          probeChannel.subscribe((status: string) => {
            if (status === 'SUBSCRIBED') {
              finish(true, 'SUBSCRIBED');
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
              finish(false, status);
            }
          });
        });

        const latency = Math.round(performance.now() - start);
        if (probeResult.ok) {
          updateDiagItem('realtime', {
            status: 'ok',
            latencyMs: latency,
            detail: `قناة البث الفوري متصلة بنجاح (${probeResult.status})`,
          });
        } else {
          let diag = 'فشل الاشتراك في قناة البث الفوري.';
          if (probeResult.status === 'TIMEOUT') {
            diag = 'انتهت مهلة اتصال WebSocket (5.5s). قد يكون Realtime محجوباً بشبكة VPN أو جدار حماية.';
          } else if (probeResult.status === 'CHANNEL_ERROR') {
            diag = 'رفض خادم Supabase قناة Realtime. تحقق من تفعيل خيار Realtime في إعدادات لوحة التحكم.';
          }
          updateDiagItem('realtime', {
            status: 'error',
            latencyMs: latency,
            detail: `حالة القناة: ${probeResult.status}`,
            diagnosis: diag,
            technicalError: `Realtime status returned: ${probeResult.status}`,
          });
        }
      } catch (err: any) {
        updateDiagItem('realtime', {
          status: 'error',
          latencyMs: Math.round(performance.now() - start),
          detail: err?.message || 'فشل فحص Realtime',
          diagnosis: 'حدث استثناء أثناء محاولة فتح اتصال WebSocket.',
          technicalError: String(err?.message || err),
        });
      }
    };

    // 3. Supabase Storage Reachability Check
    const checkStorage = async () => {
      const start = performance.now();
      try {
        if (!client) {
          throw new Error('Supabase client unavailable');
        }
        const { data: buckets, error: storageErr } = await client.storage.listBuckets();
        const latency = Math.round(performance.now() - start);

        if (storageErr) {
          let diag = 'تعذر استعلام حاويات التخزين في Supabase.';
          if (/policy|permission|403|unauthorized/i.test(storageErr.message)) {
            diag = 'صلاحية Storage محظورة لغير المسؤولين أو تتطلب مفتاح خدمة Service Role.';
          }
          updateDiagItem('storage', {
            status: 'error',
            latencyMs: latency,
            detail: storageErr.message || 'خطأ في استعلام الحاويات',
            diagnosis: diag,
            technicalError: storageErr.message,
          });
          return;
        }

        const bucketNames = Array.isArray(buckets) ? buckets.map((b) => b.name) : [];
        updateDiagItem('storage', {
          status: 'ok',
          latencyMs: latency,
          detail: `خادم التخزين مستجيب (${bucketNames.length} حاويات: ${bucketNames.slice(0, 3).join(', ') || 'جاهز'})`,
        });
      } catch (err: any) {
        updateDiagItem('storage', {
          status: 'error',
          latencyMs: Math.round(performance.now() - start),
          detail: err?.message || 'فشل فحص التخزين',
          diagnosis: 'تعذر الاتصال بخدمة Supabase Storage.',
          technicalError: String(err?.message || err),
        });
      }
    };

    // 4. Bisho Cinema Engine Check
    const checkCinema = async () => {
      const start = performance.now();
      try {
        const results = await searchBishoVideos('أفلام', undefined, { forceFresh: true });
        const latency = Math.round(performance.now() - start);
        const source = getLastBishoSearchSource();

        if (Array.isArray(results) && results.length > 0) {
          updateDiagItem('cinema', {
            status: 'ok',
            latencyMs: latency,
            detail: `${results.length} فيديو مسترجع بنجاح عبر [${source}]`,
          });
        } else {
          updateDiagItem('cinema', {
            status: 'error',
            latencyMs: latency,
            detail: '0 نتائج مرجعة من المحرك',
            diagnosis: 'لم يرجع محرك البحث أي فيديوهات. قد تكون جميع المرايا العامة محجوبة مؤقتاً.',
            technicalError: 'Empty search result array returned',
          });
        }
      } catch (err: any) {
        const latency = Math.round(performance.now() - start);
        updateDiagItem('cinema', {
          status: 'error',
          latencyMs: latency,
          detail: err?.message || 'فشل استدعاء محرك البحث',
          diagnosis: 'تعذر الاتصال بمرايا Piped/Invidious وواجهة YouTube. قد يتطلب إضافة VITE_YOUTUBE_API_KEY أو التحقق من خادم الوسيط.',
          technicalError: String(err?.message || err),
        });
      }
    };

    // 5. Gemini API Key & Route Check
    const checkGemini = async () => {
      const start = performance.now();
      try {
        // Query server route /api/gemini/status with 4s timeout
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 4000);
        let serverConfigured: boolean | null = null;
        let serverSource = '';

        try {
          const res = await fetch('/api/gemini/status', { signal: controller.signal });
          if (res.ok) {
            const data = await res.json().catch(() => null);
            if (data && typeof data.configured === 'boolean') {
              serverConfigured = data.configured;
              serverSource = data.source || '';
            }
          }
        } catch {
          // Fall through
        } finally {
          window.clearTimeout(timer);
        }

        const latency = Math.round(performance.now() - start);
        const clientKey = String(
          import.meta.env.VITE_GEMINI_API_KEY || ''
        ).trim();

        if (serverConfigured === true) {
          updateDiagItem('gemini', {
            status: 'ok',
            latencyMs: latency,
            detail: `المفتاح مهيأ ونشط في الخادم (${serverSource})`,
          });
        } else if (serverConfigured === false) {
          updateDiagItem('gemini', {
            status: 'error',
            latencyMs: latency,
            detail: 'GEMINI_API_KEY غير موجود في الخادم',
            diagnosis: 'مفتاح الذكاء الاصطناعي مفقود في خادم التطبيق (Settings > Secrets). بدون هذا المفتاح لن تعمل ميزات الفحص ومحادثة الذكاء الاصطناعي.',
            technicalError: 'Server reports GEMINI_API_KEY is missing/empty',
          });
        } else if (clientKey) {
          updateDiagItem('gemini', {
            status: 'ok',
            latencyMs: latency,
            detail: 'مفتاح VITE_GEMINI_API_KEY مهيأ في بيئة العميل',
          });
        } else {
          updateDiagItem('gemini', {
            status: 'error',
            latencyMs: latency,
            detail: 'مفتاح GEMINI_API_KEY غير معرّف',
            diagnosis: 'لم يتم العثور على مفتاح GEMINI_API_KEY في الخادم أو العميل. يرجى إضافته في لوحة التحكم Secrets.',
            technicalError: 'No GEMINI_API_KEY or VITE_GEMINI_API_KEY detected',
          });
        }
      } catch (err: any) {
        updateDiagItem('gemini', {
          status: 'error',
          latencyMs: Math.round(performance.now() - start),
          detail: err?.message || 'فشل فحص مفتاح الذكاء الاصطناعي',
          diagnosis: 'تعذر الاتصال بمسار فحص الذكاء الاصطناعي.',
          technicalError: String(err?.message || err),
        });
      }
    };

    await Promise.allSettled([
      checkDbAuth(),
      checkRealtime(),
      checkStorage(),
      checkCinema(),
      checkGemini(),
    ]);

    setIsRunningDiagnostics(false);
  }, [isDevAccount, isRunningDiagnostics, supabaseConfig]);

  // AUTO-RUN ON OPEN
  const autoRunFiredRef = useRef(false);
  useEffect(() => {
    if (!isDevAccount || autoRunFiredRef.current) return;
    autoRunFiredRef.current = true;
    void runFullDiagnostics();
  }, [isDevAccount, runFullDiagnostics]);

  // Overall Score Calculation
  const totalChecks = diagnostics.length;
  const passedChecks = diagnostics.filter((d) => d.status === 'ok').length;
  const failedChecks = diagnostics.filter((d) => d.status === 'error').length;
  const isAllHealthy = hasRunDiagnostics && passedChecks === totalChecks;

  // Copy Full Bug Report
  const handleCopyBugReport = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const now = new Date();
    const timeStr = `${now.toLocaleDateString('en-CA')} ${now.toLocaleTimeString('en-GB')}`;
    const clientLogs = getDevQaErrorLogs().slice(0, 5);

    const lines: string[] = [];
    lines.push('=== تقرير تشخيص مختبر вιѕнσ (Bug Report) ===');
    lines.push(`التاريخ: ${timeStr}`);
    lines.push(`المستخدم: ${currentUser?.username || currentUser?.email || 'N/A'}`);
    lines.push(`الحالة العامة: ${passedChecks}/${totalChecks} سليم (${failedChecks} أخطاء)`);
    lines.push('');
    lines.push('--- [نتائج الفحوصات الخمسة] ---');

    diagnostics.forEach((item, idx) => {
      const mark = item.status === 'ok' ? '✅ سليم' : item.status === 'error' ? '❌ خطأ' : '⏳ جاري';
      const lat = item.latencyMs !== null ? `(${item.latencyMs}ms)` : '';
      lines.push(`${idx + 1}. ${item.title} [${item.subtitle}]: ${mark} ${lat}`);
      lines.push(`   التفاصيل: ${item.detail}`);
      if (item.diagnosis) {
        lines.push(`   التشخيص الذكي: ${item.diagnosis}`);
      }
      if (item.technicalError) {
        lines.push(`   الخطأ التقني: ${item.technicalError}`);
      }
    });

    lines.push('');
    lines.push('--- [آخر الأخطاء والعمليات المرصودة لحظياً] ---');
    if (clientLogs.length === 0) {
      lines.push('لا توجد أخطاء مسجلة في سجل الجلسة.');
    } else {
      clientLogs.forEach((log) => {
        const statusPart =
          log.status || log.durationMs !== undefined
            ? ` [${[log.status, log.durationMs !== undefined ? `${log.durationMs}ms` : ''].filter(Boolean).join(' • ')}]`
            : '';
        lines.push(`[${log.timestamp}] [${log.category.toUpperCase()}] ${log.operation}${statusPart}`);
        lines.push(`  السبب المحتمل: ${log.arabicReason}`);
        lines.push(`  الرسالة: ${log.rawMessage}`);
        if (log.url) {
          lines.push(`  URL: ${log.url}`);
        }
        if (log.detail) {
          lines.push(`  └─ ${log.detail}`);
        }
      });
    }

    const reportText = lines.join('\n');
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(reportText);
        copied = true;
      }
    } catch {}

    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = reportText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {}
    }

    if (copied) {
      setReportCopied(true);
      showToast('تم نسخ تقرير الأخطاء التشخيصي بنجاح 📋', undefined, 'success');
      window.setTimeout(() => setReportCopied(false), 2000);
    } else {
      showToast('تعذر نسخ التقرير تلقائياً', undefined, 'error');
    }
  }, [currentUser, diagnostics, failedChecks, passedChecks, showToast, totalChecks]);

  // ---------------------------------------------------------------------------
  // 2. Cinema & XP Sandbox State
  // ---------------------------------------------------------------------------
  const currentUserId = String(currentUser?.id || realAuthSession?.user?.id || '').trim();
  const watchXpKey = currentUserId ? `bisho_watch_xp_${currentUserId}` : '';

  const readWatchXpDisplay = useCallback(() => {
    if (!watchXpKey || typeof window === 'undefined') return 0;
    try {
      const val = Number(localStorage.getItem(watchXpKey));
      return Number.isFinite(val) && val > 0 ? Math.min(30, Math.floor(val)) : 0;
    } catch {
      return 0;
    }
  }, [watchXpKey]);

  const [storedWatchXp, setStoredWatchXp] = useState<number>(() => readWatchXpDisplay());
  const [mockWatcherEnabled, setMockWatcherEnabled] = useState<boolean>(() =>
    getQaMockWatcherEnabled(currentUser, realAuthSession)
  );

  useEffect(() => {
    setStoredWatchXp(readWatchXpDisplay());
  }, [readWatchXpDisplay]);

  useEffect(() => {
    setMockWatcherEnabled(getQaMockWatcherEnabled(currentUser, realAuthSession));
  }, [currentUser, realAuthSession]);

  const handleFillWatchXp = () => {
    if (!isDevAccount || !watchXpKey) return;
    try {
      localStorage.setItem(watchXpKey, '30');
      window.dispatchEvent(
        new CustomEvent(BISHO_WATCH_XP_UPDATED_EVENT, {
          detail: { key: watchXpKey, value: 30 },
        })
      );
      setStoredWatchXp(30);
      showToast(
        'تمت تعبئة عداد المشاهدة (30/30) ✨',
        'افتح سينما вιѕнσ لاختبار الاستلام فوراً',
        'success'
      );
    } catch {
      showToast('تعذر تحديث localStorage', undefined, 'error');
    }
  };

  const handleToggleMockWatcher = () => {
    if (!isDevAccount) return;
    const next = !mockWatcherEnabled;
    const applied = setQaMockWatcherEnabled(next, currentUser, realAuthSession);
    setMockWatcherEnabled(applied);
    showToast(
      applied ? 'تم تفعيل محاكاة الصديق (2x) 🎬' : 'تم إيقاف محاكاة الصديق',
      applied ? 'ستظهر حالة «تشاهدان معاً الآن» وسرعة 2x في السينما' : undefined,
      'info'
    );
  };

  // ---------------------------------------------------------------------------
  // 3. Points & Level Sandbox State
  // ---------------------------------------------------------------------------
  const [isUpdatingPoints, setIsUpdatingPoints] = useState(false);
  const currentPoints = Math.max(
    0,
    Number((currentUser as any)?.points ?? currentUser?.xp ?? 0) || 0
  );
  const levelInfo = getLevelInfo(currentPoints);

  const handleAdjustPoints = useCallback(
    async (mode: 'add30' | 'add100' | 'reset') => {
      if (!isDevAccount || isUpdatingPoints) return;
      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!client) {
        showToast('عميل Supabase غير متوفر', undefined, 'error');
        return;
      }

      setIsUpdatingPoints(true);
      try {
        const {
          data: { session: liveSession },
        } = await client.auth.getSession();
        const verifiedSession = liveSession || realAuthSession;
        const verifiedUserId = liveSession?.user?.id || currentUserId;

        if (!verifiedUserId || !checkIsDevAccount(currentUser, verifiedSession)) {
          showToast('صلاحية غير مصرح بها', undefined, 'error');
          return;
        }

        const { data: profRow } = await client
          .from('profiles')
          .select('points')
          .eq('id', verifiedUserId)
          .maybeSingle();

        const basePoints =
          profRow && typeof (profRow as any).points === 'number'
            ? Math.max(0, Number((profRow as any).points) || 0)
            : currentPoints;

        const nextPoints =
          mode === 'reset'
            ? 0
            : mode === 'add100'
              ? basePoints + 100
              : basePoints + 30;
        const nextLevel = getLevelInfo(nextPoints).level;

        const { error: profErr } = await client
          .from('profiles')
          .update({ points: nextPoints, level: nextLevel })
          .eq('id', verifiedUserId);

        if (profErr) {
          const { error: fallbackErr } = await client
            .from('profiles')
            .update({ points: nextPoints })
            .eq('id', verifiedUserId);
          if (fallbackErr) {
            throw fallbackErr;
          }
        }

        try {
          await client
            .from('eva_users')
            .update({ xp: nextPoints, level: nextLevel })
            .eq('id', verifiedUserId);
        } catch {}

        setCurrentUser((prev) => {
          if (!prev || String(prev.id) !== verifiedUserId) return prev;
          const updated = {
            ...prev,
            points: nextPoints,
            xp: nextPoints,
            level: nextLevel,
          } as any;
          saveStoredSessionUser(updated);
          return updated;
        });

        setUsers((prev) =>
          prev.map((u) =>
            String(u.id) === verifiedUserId
              ? ({ ...u, points: nextPoints, xp: nextPoints, level: nextLevel } as any)
              : u
          )
        );

        setProfilesMap((prev) => {
          if (!prev[verifiedUserId]) return prev;
          return {
            ...prev,
            [verifiedUserId]: {
              ...prev[verifiedUserId],
              points: nextPoints,
              xp: nextPoints,
              level: nextLevel,
            } as any,
          };
        });

        showToast(
          mode === 'reset'
            ? 'تم تصفير نقاط حسابك إلى 0'
            : `تم تحديث نقاطك إلى ${nextPoints.toLocaleString('en-US')} (LV ${nextLevel}) ✨`,
          undefined,
          'success'
        );
      } catch (err: any) {
        showToast(
          'تعذر تحديث النقاط في Supabase',
          err?.message || undefined,
          'error'
        );
      } finally {
        setIsUpdatingPoints(false);
      }
    },
    [
      currentPoints,
      currentUser,
      currentUserId,
      isDevAccount,
      isUpdatingPoints,
      realAuthSession,
      setCurrentUser,
      setProfilesMap,
      setUsers,
      showToast,
      supabaseConfig,
    ]
  );

  // ---------------------------------------------------------------------------
  // 4. AI Moderation Tester State
  // ---------------------------------------------------------------------------
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [modPreviewUrl, setModPreviewUrl] = useState<string>('');
  const [modFileName, setModFileName] = useState<string>('');
  const [isTestingModeration, setIsTestingModeration] = useState<boolean>(false);
  const [modResult, setModResult] = useState<GeminiImageModerationResult | null>(null);
  const [modLatencyMs, setModLatencyMs] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      if (modPreviewUrl) {
        try {
          URL.revokeObjectURL(modPreviewUrl);
        } catch {}
      }
    };
  }, [modPreviewUrl]);

  const handleSelectModerationImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isDevAccount) return;

    if (modPreviewUrl) {
      try {
        URL.revokeObjectURL(modPreviewUrl);
      } catch {}
    }
    const nextUrl = URL.createObjectURL(file);
    setModPreviewUrl(nextUrl);
    setModFileName(file.name);
    setModResult(null);
    setModLatencyMs(null);
    setIsTestingModeration(true);

    const start = performance.now();
    try {
      const result = await moderateImage(file);
      setModLatencyMs(Math.round(performance.now() - start));
      setModResult(result);
    } catch {
      setModLatencyMs(Math.round(performance.now() - start));
      setModResult({
        safe: false,
        allowed: false,
        reason: 'error',
        reason_ar: 'تعذر إتمام الفحص عبر الذكاء الاصطناعي',
      });
    } finally {
      setIsTestingModeration(false);
    }
  };

  // ---------------------------------------------------------------------------
  // 4b. End-to-End Message Delivery & Latency Tester State
  // ---------------------------------------------------------------------------
  const [deliveryMembers, setDeliveryMembers] = useState<DeliveryTestMember[]>([]);
  const [isLoadingMembers, setIsLoadingMembers] = useState(false);
  const [memberLoadError, setMemberLoadError] = useState<string>('');
  const [selectedMember, setSelectedMember] = useState<DeliveryTestMember | null>(null);
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [isMemberDropdownOpen, setIsMemberDropdownOpen] = useState(false);
  const [testMessageText, setTestMessageText] = useState('رسالة اختبار من مختبر вιѕнσ ⚡');
  const [deliveryResult, setDeliveryResult] = useState<DeliveryTestResult | null>(null);
  const [isTestingDelivery, setIsTestingDelivery] = useState(false);
  const memberPickerRef = useRef<HTMLDivElement | null>(null);
  const hasAttemptedMemberLoadRef = useRef(false);

  // Close dropdown on outside click
  useEffect(() => {
    if (!isMemberDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (memberPickerRef.current && !memberPickerRef.current.contains(e.target as Node)) {
        setIsMemberDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isMemberDropdownOpen]);

  // Load real members from Supabase profiles (schema-agnostic + always pin current self-test user)
  const loadDeliveryMembers = useCallback(async () => {
    hasAttemptedMemberLoadRef.current = true;
    setIsLoadingMembers(true);
    setMemberLoadError('');

    const myId = String(currentUser?.id || realAuthSession?.user?.id || '').trim();
    const fallbackSelfUsername = String(
      currentUser?.username ||
        realAuthSession?.user?.user_metadata?.username ||
        realAuthSession?.user?.email?.split('@')[0] ||
        ''
    )
      .replace(/^@+/, '')
      .trim();

    const buildFallbackSelf = (): DeliveryTestMember | null => {
      if (!myId) return null;
      const label =
        String(
          (currentUser as any)?.full_name ||
            (currentUser as any)?.display_name ||
            (currentUser as any)?.name ||
            fallbackSelfUsername ||
            realAuthSession?.user?.user_metadata?.full_name ||
            realAuthSession?.user?.email ||
            'مستخدم'
        ).trim() || 'مستخدم';
      return {
        id: myId,
        username: fallbackSelfUsername || myId.slice(0, 8),
        displayName: label,
        handle: fallbackSelfUsername ? `@${fallbackSelfUsername}` : myId.slice(0, 8),
        avatarUrl: String(currentUser?.avatar || (currentUser as any)?.avatar_url || '').trim(),
        isSelf: true,
      };
    };

    const normalizeProfileRow = (row: any, isSelfRow = false): DeliveryTestMember => {
      const id = String(row?.id || '').trim();
      const cleanUsername = String(row?.username || '')
        .replace(/^@+/, '')
        .trim();
      const label =
        String(
          row?.full_name ||
            row?.display_name ||
            row?.name ||
            cleanUsername ||
            'مستخدم'
        ).trim() || 'مستخدم';
      const handle = cleanUsername ? `@${cleanUsername}` : id.slice(0, 8);
      const avatarUrl = String(row?.avatar_url || row?.avatar || '').trim();
      return {
        id,
        username: cleanUsername || id.slice(0, 8),
        displayName: label,
        handle,
        avatarUrl,
        isSelf: isSelfRow,
      };
    };

    try {
      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!client) {
        const msg = 'عميل Supabase غير مهيأ حالياً';
        setMemberLoadError(msg);
        devLogger.logOperation('جلب أعضاء اختبار الرسائل (profiles)', msg, {
          category: 'network',
          source: 'SUPABASE',
        });
        const selfOnly = buildFallbackSelf();
        if (selfOnly) {
          setDeliveryMembers([selfOnly]);
          setSelectedMember((prev) => prev || selfOnly);
        } else {
          setDeliveryMembers([]);
        }
        return;
      }

      const { data, error } = await client
        .from('profiles')
        .select('*')
        .limit(50);

      if (error) {
        const exactError =
          String((error as any)?.message || (error as any)?.details || error || 'Supabase error');
        setMemberLoadError(exactError);
        devLogger.logOperation('جلب أعضاء اختبار الرسائل (profiles)', error, {
          category: 'network',
          source: 'SUPABASE',
        });
        const selfOnly = buildFallbackSelf();
        if (selfOnly) {
          setDeliveryMembers([selfOnly]);
          setSelectedMember((prev) => prev || selfOnly);
        } else {
          setDeliveryMembers([]);
        }
        return;
      }

      const rows = Array.isArray(data) ? data : [];
      const selfFromDb = myId
        ? rows.find((r: any) => String(r?.id || '').trim() === myId)
        : undefined;
      const pinnedSelf = selfFromDb
        ? normalizeProfileRow(selfFromDb, true)
        : buildFallbackSelf();

      const seenIds = new Set<string>();
      const combined: DeliveryTestMember[] = [];

      if (pinnedSelf && pinnedSelf.id) {
        seenIds.add(pinnedSelf.id);
        combined.push(pinnedSelf);
      }

      for (const row of rows) {
        const rowId = String(row?.id || '').trim();
        if (!rowId || seenIds.has(rowId)) continue;
        seenIds.add(rowId);
        combined.push(normalizeProfileRow(row, false));
      }

      setDeliveryMembers(combined);
      setSelectedMember((prev) => {
        if (prev) {
          const updatedMatch = combined.find((m) => m.id === prev.id);
          if (updatedMatch) return updatedMatch;
        }
        return combined[0] || null;
      });
    } catch (err: any) {
      const exactError = String(err?.message || err || 'فشل غير متوقع أثناء جلب الأعضاء');
      setMemberLoadError(exactError);
      devLogger.logOperation('جلب أعضاء اختبار الرسائل (profiles)', err, {
        category: 'network',
        source: 'SUPABASE',
      });
      const selfOnly = buildFallbackSelf();
      if (selfOnly) {
        setDeliveryMembers([selfOnly]);
        setSelectedMember((prev) => prev || selfOnly);
      } else {
        setDeliveryMembers([]);
      }
    } finally {
      setIsLoadingMembers(false);
    }
  }, [currentUser, realAuthSession, supabaseConfig]);

  useEffect(() => {
    if (activeTab === 'simulation' && isDevAccount && !hasAttemptedMemberLoadRef.current) {
      void loadDeliveryMembers();
    }
  }, [activeTab, isDevAccount, loadDeliveryMembers]);

  // Run End-to-End Delivery & Latency Measurement
  const handleRunDeliveryTest = async () => {
    if (!isDevAccount || isTestingDelivery) return;
    if (!selectedMember) {
      showToast('يرجى اختيار عضو للاختبار أولاً', undefined, 'info');
      return;
    }

    const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!client) {
      showToast('عميل Supabase غير متوفر', undefined, 'error');
      return;
    }

    const myId = String(currentUser?.id || realAuthSession?.user?.id || '').trim();
    const partnerId = String(selectedMember.id).trim();

    if (!myId || !partnerId) {
      showToast('معرف المستخدم أو الطرف الآخر مفقود', undefined, 'error');
      return;
    }

    const convId = [myId, partnerId].sort().join('_');
    const messageText = testMessageText.trim() || 'رسالة اختبار من مختبر вιѕнσ ⚡';

    setIsTestingDelivery(true);
    setDeliveryResult({
      status: 'running',
      dbLatencyMs: null,
      realtimeLatencyMs: null,
      realtimeTimedOut: false,
      insertedMessageId: null,
      insertedTable: null,
    });

    const nowIso = new Date().toISOString();
    const testPayload: Record<string, any> = {
      sender_id: myId,
      receiver_id: partnerId,
      content: messageText,
      text: messageText,
      conversation_id: convId,
      is_read: false,
      created_at: nowIso,
    };

    // 2. Open temporary Realtime listener before inserting
    const tempChannelName = `probe_deliv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    let tempChannel = client.channel(tempChannelName);

    let realtimeResolved = false;
    let timerId: number | null = null;

    const cleanupRealtime = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      try {
        void client.removeChannel(tempChannel);
      } catch {}
    };

    const t0 = performance.now();

    const realtimePromise = new Promise<{ latencyMs: number | null; timedOut: boolean }>((resolve) => {
      timerId = window.setTimeout(() => {
        if (realtimeResolved) return;
        realtimeResolved = true;
        cleanupRealtime();
        resolve({ latencyMs: null, timedOut: true });
      }, 6000);

      const onIncoming = (payload: any) => {
        const row = payload?.new;
        if (!row) return;

        const matchesConv =
          String(row.conversation_id || '') === convId ||
          (String(row.sender_id || '') === myId && String(row.receiver_id || '') === partnerId);
        const matchesContent = String(row.content || row.text || '') === messageText;

        if (matchesConv && matchesContent) {
          if (realtimeResolved) return;
          realtimeResolved = true;
          const latency = Math.round(performance.now() - t0);
          cleanupRealtime();
          resolve({ latencyMs: latency, timedOut: false });
        }
      };

      tempChannel = tempChannel
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'eva_messages',
            filter: `conversation_id=eq.${convId}`,
          },
          onIncoming
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `conversation_id=eq.${convId}`,
          },
          onIncoming
        );

      tempChannel.subscribe();
    });

    // 3. Insert into DB and measure dbLatencyMs
    try {
      let insertedId: string | null = null;
      let targetTable: 'eva_messages' | 'messages' = 'eva_messages';
      let dbError: any = null;

      // Primary attempt: eva_messages
      const { data: evaData, error: evaErr } = await client
        .from('eva_messages')
        .insert([testPayload])
        .select('id')
        .single();

      if (!evaErr && evaData?.id) {
        insertedId = String(evaData.id);
        targetTable = 'eva_messages';
      } else {
        // Fallback attempt: messages
        const { data: msgData, error: msgErr } = await client
          .from('messages')
          .insert([testPayload])
          .select('id')
          .single();

        if (!msgErr && msgData?.id) {
          insertedId = String(msgData.id);
          targetTable = 'messages';
        } else {
          dbError = msgErr || evaErr;
        }
      }

      const dbLatency = Math.round(performance.now() - t0);

      if (dbError || !insertedId) {
        cleanupRealtime();
        const mapped = mapMessageInsertErrorToDiagnosis(dbError);
        setDeliveryResult({
          status: 'error',
          dbLatencyMs: dbLatency,
          realtimeLatencyMs: null,
          realtimeTimedOut: false,
          insertedMessageId: null,
          insertedTable: null,
          error: {
            code: mapped.code,
            title: mapped.title,
            diagnosis: mapped.diagnosis,
            rawMessage: String(dbError?.message || 'فشل إدراج الرسالة في قاعدة البيانات'),
          },
        });
        setIsTestingDelivery(false);
        return;
      }

      // 4. Await Realtime echo with 6000ms timeout
      const rtResult = await realtimePromise;

      setDeliveryResult({
        status: 'success',
        dbLatencyMs: dbLatency,
        realtimeLatencyMs: rtResult.latencyMs,
        realtimeTimedOut: rtResult.timedOut,
        insertedMessageId: insertedId,
        insertedTable: targetTable,
        isDeleted: false,
        isDeleting: false,
      });

      showToast('تم فحص إرسال الرسالة بنجاح ⚡', undefined, 'success');
    } catch (err: any) {
      cleanupRealtime();
      const mapped = mapMessageInsertErrorToDiagnosis(err);
      setDeliveryResult({
        status: 'error',
        dbLatencyMs: null,
        realtimeLatencyMs: null,
        realtimeTimedOut: false,
        insertedMessageId: null,
        insertedTable: null,
        error: {
          code: mapped.code,
          title: mapped.title,
          diagnosis: mapped.diagnosis,
          rawMessage: String(err?.message || err),
        },
      });
    } finally {
      setIsTestingDelivery(false);
    }
  };

  // Delete test message from DB
  const handleDeleteTestMessage = async () => {
    if (!deliveryResult?.insertedMessageId || !deliveryResult?.insertedTable) return;
    const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!client) return;

    setDeliveryResult((prev) => (prev ? { ...prev, isDeleting: true } : null));
    try {
      const { error } = await client
        .from(deliveryResult.insertedTable)
        .delete()
        .eq('id', deliveryResult.insertedMessageId);

      if (error) {
        showToast('تعذر حذف رسالة الاختبار', error.message, 'error');
        setDeliveryResult((prev) => (prev ? { ...prev, isDeleting: false } : null));
      } else {
        showToast('تم حذف رسالة الاختبار بنجاح 🗑️', undefined, 'success');
        setDeliveryResult((prev) => (prev ? { ...prev, isDeleted: true, isDeleting: false } : null));
      }
    } catch (err: any) {
      showToast('خطأ أثناء الحذف', err?.message, 'error');
      setDeliveryResult((prev) => (prev ? { ...prev, isDeleting: false } : null));
    }
  };

  // ---------------------------------------------------------------------------
  // 5. Live Real-Time Operations & Error Monitor State (Up to 100 Entries)
  // ---------------------------------------------------------------------------
  const [errorLogs, setErrorLogs] = useState<DevQaErrorEntry[]>(() => getDevQaErrorLogs());
  const [logFilter, setLogFilter] = useState<LogFilterKey>('all');
  const [expandedLogIds, setExpandedLogIds] = useState<Record<string, boolean>>({});
  const [copiedLogId, setCopiedLogId] = useState<string | null>(null);
  const [liveToastEnabled, setLiveToastEnabledState] = useState<boolean>(() =>
    getLiveErrorToastEnabled(currentUser, realAuthSession)
  );

  useEffect(() => {
    setLiveToastEnabledState(getLiveErrorToastEnabled(currentUser, realAuthSession));
  }, [currentUser, realAuthSession]);

  useEffect(() => {
    if (!isDevAccount) return;
    const syncToastFlag = () => {
      setLiveToastEnabledState(getLiveErrorToastEnabled(currentUser, realAuthSession));
    };
    window.addEventListener(BISHO_DEV_LIVE_TOAST_EVENT, syncToastFlag);
    return () => window.removeEventListener(BISHO_DEV_LIVE_TOAST_EVENT, syncToastFlag);
  }, [isDevAccount, currentUser, realAuthSession]);

  useEffect(() => {
    if (!isDevAccount) return;
    setErrorLogs([...getDevQaErrorLogs()]);
    return subscribeDevQaErrorLogs(() => {
      setErrorLogs([...getDevQaErrorLogs()]);
    });
  }, [isDevAccount]);

  const handleToggleLiveToast = () => {
    if (!isDevAccount) return;
    const next = !liveToastEnabled;
    const applied = setLiveErrorToastEnabled(next, currentUser, realAuthSession);
    setLiveToastEnabledState(applied);
    showToast(
      applied ? 'تم تفعيل التنبيه اللحظي العائم 🔔' : 'تم إيقاف التنبيه اللحظي العائم',
      undefined,
      'info'
    );
  };

  const handleClearErrorLogs = () => {
    clearDevQaErrorLogs();
    setErrorLogs([]);
    setExpandedLogIds({});
    showToast('تم مسح سجل العمليات والأخطاء', undefined, 'info');
  };

  const copyPlainText = async (text: string): Promise<boolean> => {
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {}
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {}
    }
    return copied;
  };

  const formatEntryForCopy = (entry: DevQaErrorEntry) => {
    const meta = [
      entry.status ? `HTTP ${entry.status}` : '',
      entry.durationMs !== undefined ? `${entry.durationMs}ms` : '',
      entry.errorCode ? `Code: ${entry.errorCode}` : '',
    ]
      .filter(Boolean)
      .join(' • ');
    return [
      `[${entry.timestamp}] [${entry.category.toUpperCase()} / ${entry.source}] ${entry.operation}${meta ? ` (${meta})` : ''}`,
      `السبب المحتمل: ${entry.arabicReason}`,
      `الرسالة: ${entry.rawMessage}`,
      entry.url ? `URL: ${entry.url}` : '',
      entry.detail ? `التفاصيل:\n${entry.detail}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopySingleLog = async (entry: DevQaErrorEntry) => {
    const copied = await copyPlainText(formatEntryForCopy(entry));
    if (copied) {
      setCopiedLogId(entry.id);
      showToast('تم نسخ تفاصيل الخطأ 📋', undefined, 'success');
      window.setTimeout(() => {
        setCopiedLogId((cur) => (cur === entry.id ? null : cur));
      }, 1800);
    }
  };

  const handleCopyLogs = async () => {
    if (typeof window === 'undefined' || errorLogs.length === 0) return;
    const header = `=== تقرير مراقب العمليات اللحظي вιѕнσ (${errorLogs.length}/100) ===\n`;
    const text =
      header +
      errorLogs.map((entry, idx) => `#${idx + 1}\n${formatEntryForCopy(entry)}`).join('\n\n---\n\n');

    const copied = await copyPlainText(text);
    if (copied) {
      setLogsCopied(true);
      showToast('تم نسخ التقرير الكامل بنجاح 📋', undefined, 'success');
      window.setTimeout(() => setLogsCopied(false), 1800);
    }
  };

  const logCounts = {
    all: errorLogs.length,
    network: errorLogs.filter((l) => l.category === 'network').length,
    runtime: errorLogs.filter((l) => l.category === 'runtime').length,
    media: errorLogs.filter((l) => l.category === 'media').length,
  };

  const filteredLogs =
    logFilter === 'all'
      ? errorLogs
      : errorLogs.filter((entry) => entry.category === logFilter);

  // Hard guard: never render anything for non-developer accounts
  if (!isDevAccount) {
    return null;
  }

  const renderStatusBadge = (status: DiagnosticStatus, latency: number | null) => {
    if (status === 'running') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-fuchsia-500/10 text-[#9333EA] dark:text-[#E879F9] border border-fuchsia-500/20">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>جاري...</span>
        </span>
      );
    }
    if (status === 'ok') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 tabular-nums">
          <span>✅ سليم</span>
          {latency !== null && <span dir="ltr">({latency}ms)</span>}
        </span>
      );
    }
    if (status === 'error') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/12 text-rose-600 dark:text-rose-400 border border-rose-500/25 tabular-nums">
          <span>❌ خطأ</span>
          {latency !== null && <span dir="ltr">({latency}ms)</span>}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 dark:bg-white/[0.06] text-zinc-500 dark:text-zinc-400">
        جاهز
      </span>
    );
  };

  const getDeliveryLatencyBadgeClass = (ms: number | null, timedOut = false) => {
    if (timedOut) return 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25';
    if (ms === null) return 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-500 border-zinc-200 dark:border-white/[0.08]';
    if (ms < 300) return 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25';
    if (ms <= 800) return 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25';
    return 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25';
  };

  const filteredMembers = deliveryMembers.filter((m) => {
    const q = memberSearchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      m.displayName.toLowerCase().includes(q) ||
      m.handle.toLowerCase().includes(q) ||
      m.username.toLowerCase().includes(q) ||
      m.id.toLowerCase().includes(q)
    );
  });

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[200] w-full h-[100dvh] overflow-y-auto scroll-container bg-[#F6F6F9] dark:bg-[#000000] text-[#09090B] dark:text-white transition-colors duration-200"
    >
      <div className="max-w-xl mx-auto w-full min-h-full flex flex-col">
        {/* Sleek Non-Cramped Top Sticky Header */}
        <header className="sticky top-0 z-30 h-14 px-3.5 backdrop-blur-xl bg-white/92 dark:bg-[#000000]/90 border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2.5 transition-colors">
          {/* Right: Flask Icon + Full Crisp Title (Zero Truncation) */}
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <div className="w-8 h-8 rounded-[10px] bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-[0_2px_10px_rgba(192,38,211,0.35)] flex items-center justify-center shrink-0">
              <FlaskConical className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <h1 className="text-[15.5px] font-black text-[#09090B] dark:text-white tracking-tight flex items-center gap-1">
                <span>مختبر</span>
                <span dir="ltr" className="inline-flex items-baseline font-black tracking-wide">
                  <span>вιѕн</span>
                  <span className="bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] bg-clip-text text-transparent">
                    σ
                  </span>
                </span>
              </h1>
              <span
                dir="ltr"
                className="px-1.5 py-0.5 rounded-md text-[9.5px] font-extrabold tracking-wider uppercase bg-fuchsia-500/12 text-[#9333EA] dark:text-[#E879F9] border border-fuchsia-500/25 shrink-0"
              >
                QA
              </span>
            </div>
          </div>

          {/* Left: Compact Circular Copy Link Button + Compact Pill "خروج" */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              title="نسخ رابط المختبر المستقل"
              aria-label="نسخ رابط المختبر"
              onClick={() => void handleCopyDevLabUrl()}
              className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-white/[0.08] hover:bg-zinc-200/80 dark:hover:bg-white/[0.14] border border-zinc-200/80 dark:border-white/[0.1] text-zinc-700 dark:text-zinc-200 flex items-center justify-center active:scale-90 transition-transform cursor-pointer shrink-0"
            >
              {linkCopied ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Link2 className="w-3.5 h-3.5 text-[#9333EA] dark:text-[#E879F9]" />
              )}
            </button>
            <button
              type="button"
              onClick={handleReturnToApp}
              className="h-8 px-3 rounded-full bg-[#09090B] dark:bg-white text-white dark:text-[#09090B] text-[12px] font-bold flex items-center gap-1.5 active:scale-95 transition-transform cursor-pointer shrink-0"
            >
              <LogOut className="w-3 h-3 rotate-180" />
              <span>خروج</span>
            </button>
          </div>
        </header>

        {/* 3-Tab Segmented Navigation Bar */}
        <nav
          aria-label="أقسام المختبر"
          className="sticky top-14 z-20 px-3.5 py-2 backdrop-blur-xl bg-white/80 dark:bg-[#000000]/80 border-b border-zinc-200/60 dark:border-white/[0.06]"
        >
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-zinc-100 dark:bg-white/[0.05] border border-zinc-200/60 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => setActiveTab('diagnostics')}
              className={`h-9 rounded-xl text-[12.5px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'diagnostics'
                  ? 'bg-white dark:bg-[#18181B] text-[#09090B] dark:text-white shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5 text-[#9333EA] dark:text-[#E879F9]" />
              <span>التشخيص</span>
              {failedChecks > 0 && (
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('simulation')}
              className={`h-9 rounded-xl text-[12.5px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'simulation'
                  ? 'bg-white dark:bg-[#18181B] text-[#09090B] dark:text-white shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5 text-orange-500" />
              <span>المحاكاة</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('logs')}
              className={`h-9 rounded-xl text-[12.5px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'logs'
                  ? 'bg-white dark:bg-[#18181B] text-[#09090B] dark:text-white shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 text-emerald-500" />
              <span>السجلات</span>
              {errorLogs.length > 0 && (
                <span
                  dir="ltr"
                  className="px-1.5 py-0.2 rounded-full text-[9.5px] font-black bg-rose-500 text-white tabular-nums"
                >
                  {errorLogs.length}
                </span>
              )}
            </button>
          </div>
        </nav>

        {/* Tab Contents */}
        <main className="px-3.5 pt-3 pb-16 flex-1 space-y-3.5">
          {/* =================================================================== */}
          {/* TAB 1: DIAGNOSTICS (Auto-scanner & smart error diagnosis)           */}
          {/* =================================================================== */}
          {activeTab === 'diagnostics' && (
            <div className="space-y-3">
              {/* Top Smart Summary Card */}
              <section className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.08] p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border ${
                        isAllHealthy
                          ? 'bg-emerald-500/12 border-emerald-500/25 text-emerald-600 dark:text-emerald-400'
                          : failedChecks > 0
                            ? 'bg-rose-500/12 border-rose-500/25 text-rose-600 dark:text-rose-400'
                            : 'bg-zinc-100 dark:bg-white/[0.08] border-zinc-200 dark:border-white/[0.1] text-zinc-500'
                      }`}
                    >
                      {isRunningDiagnostics ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : isAllHealthy ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : (
                        <AlertTriangle className="w-5 h-5" />
                      )}
                    </div>
                    <div>
                      <h2 className="text-[14.5px] font-extrabold text-[#09090B] dark:text-white leading-snug">
                        {isRunningDiagnostics
                          ? 'جاري فحص الأنظمة الحيوية...'
                          : isAllHealthy
                            ? 'جميع الأنظمة سليمة ومتصلة'
                            : failedChecks > 0
                              ? `تم رصد ${failedChecks} مشكلة تتطلب الانتباه`
                              : 'الفحص التلقائي جاهز'}
                      </h2>
                      <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400">
                        النتيجة: {passedChecks} من أصل {totalChecks} فحوصات ناجحة
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isRunningDiagnostics}
                      onClick={() => void runFullDiagnostics()}
                      className="h-8 px-3 rounded-full bg-zinc-100 dark:bg-white/[0.08] hover:bg-zinc-200/70 dark:hover:bg-white/[0.14] text-[#09090B] dark:text-white text-[11.5px] font-bold flex items-center gap-1 active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${isRunningDiagnostics ? 'animate-spin' : ''}`} />
                      <span>إعادة الفحص</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyBugReport()}
                      className="h-8 px-3 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[11.5px] font-bold shadow-[0_2px_10px_rgba(192,38,211,0.3)] flex items-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
                    >
                      {reportCopied ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>نسخ تقرير الأخطاء</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* 5 Real Deep Checks */}
              <div className="space-y-2.5">
                {diagnostics.map((item) => {
                  const Icon = item.icon;
                  const isError = item.status === 'error';
                  const isOk = item.status === 'ok';

                  return (
                    <article
                      key={item.id}
                      className={`rounded-[20px] bg-white dark:bg-[#0B0B0F] border p-3.5 space-y-2.5 transition-all shadow-xs ${
                        isError
                          ? 'border-rose-500/40 dark:border-rose-500/30 bg-rose-500/[0.02]'
                          : isOk
                            ? 'border-zinc-200/80 dark:border-white/[0.07]'
                            : 'border-zinc-200/60 dark:border-white/[0.05]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                              isError
                                ? 'bg-rose-500/12 border-rose-500/25 text-rose-600 dark:text-rose-400'
                                : isOk
                                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-zinc-100 dark:bg-white/[0.05] border-zinc-200 dark:border-white/[0.08] text-zinc-500'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-[13.5px] font-extrabold text-[#09090B] dark:text-white leading-snug truncate">
                              {item.title}
                            </h3>
                            <p
                              dir="ltr"
                              className="text-[10.5px] text-zinc-400 dark:text-zinc-500 truncate text-right font-medium"
                            >
                              {item.subtitle}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {renderStatusBadge(item.status, item.latencyMs)}
                        </div>
                      </div>

                      {/* Detail row */}
                      <div className="px-3 py-1.5 rounded-xl bg-[#F6F6F9] dark:bg-white/[0.03] border border-zinc-200/60 dark:border-white/[0.04] text-[11.5px] text-zinc-600 dark:text-zinc-300">
                        {item.detail}
                      </div>

                      {/* Smart Arabic Diagnosis on Error */}
                      {isError && (
                        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 space-y-1 text-rose-700 dark:text-rose-300">
                          <div className="flex items-center gap-1.5 text-[11.5px] font-bold">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>التشخيص والسبب المقترح:</span>
                          </div>
                          <p className="text-[11.5px] leading-relaxed">
                            {item.diagnosis || 'يرجى مراجعة سجلات الخادم والاتصال بالشبكة.'}
                          </p>
                          {item.technicalError && (
                            <p
                              dir="ltr"
                              className="font-mono text-[10px] text-rose-600/80 dark:text-rose-400/80 pt-1 border-t border-rose-500/15 break-all text-left"
                            >
                              {item.technicalError}
                            </p>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* =================================================================== */}
          {/* TAB 2: SIMULATION (Cinema XP, Points & Levels, AI Moderation)       */}
          {/* =================================================================== */}
          {activeTab === 'simulation' && (
            <div className="space-y-3.5">
              {/* Tool 0: End-to-End Message Delivery & Latency Tester */}
              <section className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs p-4 space-y-3.5">
                {/* Header */}
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-blue-500/12 border border-blue-500/20 text-blue-500 flex items-center justify-center shrink-0">
                      <Send className="w-[18px] h-[18px] -rotate-45" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-[14px] font-bold text-[#09090B] dark:text-zinc-100 leading-snug">
                        اختبار إرسال وسرعة وصول الرسائل
                      </h2>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        قياس سرعة الحفظ (DB) والبث اللحظي (Realtime) وتشخيص الأعطال
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadDeliveryMembers()}
                    disabled={isLoadingMembers}
                    title="تحديث قائمة الأعضاء"
                    className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-white/[0.05] hover:bg-zinc-200 dark:hover:bg-white/[0.09] text-zinc-600 dark:text-zinc-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        isLoadingMembers ? 'animate-spin text-blue-500' : ''
                      }`}
                    />
                  </button>
                </div>

                {/* Member Picker (Searchable Dropdown) */}
                <div className="space-y-1.5 relative" ref={memberPickerRef}>
                  <label className="text-[11.5px] font-bold text-zinc-600 dark:text-zinc-300 flex items-center justify-between">
                    <span>المستلم المستهدف</span>
                    {deliveryMembers.length > 0 && (
                      <span className="text-[10px] text-zinc-400 font-normal">
                        ({deliveryMembers.length} عضو متاح)
                      </span>
                    )}
                  </label>

                  {/* Trigger Button */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setIsMemberDropdownOpen((prev) => !prev)}
                      className="w-full px-3 py-2.5 rounded-xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/80 dark:border-white/[0.08] hover:border-blue-500/40 text-right flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
                    >
                      {selectedMember ? (
                        <div className="flex items-center gap-2.5 min-w-0">
                          {selectedMember.avatarUrl ? (
                            <img
                              src={selectedMember.avatarUrl}
                              alt={selectedMember.displayName}
                              className="w-7 h-7 rounded-full object-cover shrink-0 border border-zinc-200 dark:border-white/10"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 font-bold text-[11px] flex items-center justify-center shrink-0">
                              {selectedMember.displayName.charAt(0) || 'U'}
                            </div>
                          )}
                          <div className="min-w-0 text-right">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <p className="text-[12.5px] font-bold text-[#09090B] dark:text-white truncate">
                                {selectedMember.displayName}
                              </p>
                              {selectedMember.isSelf && (
                                <span className="px-1.5 py-0.5 rounded-md bg-blue-500/12 text-blue-600 dark:text-blue-400 text-[9.5px] font-bold shrink-0">
                                  (حسابي — اختبار ذاتي)
                                </span>
                              )}
                            </div>
                            <p
                              dir="ltr"
                              className="text-[10.5px] text-zinc-500 dark:text-zinc-400 truncate text-right"
                            >
                              {selectedMember.handle}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <span className="text-[12px] text-zinc-400">
                          {isLoadingMembers ? 'جارٍ تحميل الأعضاء...' : 'اختر عضواً للاختبار'}
                        </span>
                      )}
                      <ChevronDown
                        className={`w-4 h-4 text-zinc-400 transition-transform duration-200 shrink-0 ${
                          isMemberDropdownOpen ? 'rotate-180 text-blue-500' : ''
                        }`}
                      />
                    </button>

                    {/* Dropdown Menu */}
                    {isMemberDropdownOpen && (
                      <div className="absolute top-full left-0 right-0 mt-1.5 z-40 rounded-2xl bg-white dark:bg-[#121218] border border-zinc-200 dark:border-white/10 shadow-xl overflow-hidden p-2 space-y-2">
                        {/* Search Input */}
                        <div className="relative">
                          <input
                            type="text"
                            value={memberSearchQuery}
                            onChange={(e) => setMemberSearchQuery(e.target.value)}
                            placeholder="ابحث بالاسم، اسم المستخدم، أو المعرف..."
                            className="w-full h-8 pr-8 pl-3 rounded-lg bg-zinc-100 dark:bg-white/[0.05] border border-zinc-200/80 dark:border-white/[0.06] text-[11.5px] text-[#09090B] dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-blue-500/50"
                          />
                          <Search className="w-3.5 h-3.5 text-zinc-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>

                        {/* Exact Supabase Error Display (Never Fail Silently) */}
                        {memberLoadError && (
                          <div className="px-2.5 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-[11px] leading-relaxed text-right">
                            <p className="font-bold">تعذر جلب الأعضاء من profiles:</p>
                            <p dir="ltr" className="font-mono text-[10.5px] break-all mt-0.5 text-left">
                              {memberLoadError}
                            </p>
                          </div>
                        )}

                        {/* List */}
                        <div className="max-h-48 overflow-y-auto space-y-1 divide-y divide-zinc-100 dark:divide-white/[0.04]">
                          {isLoadingMembers ? (
                            <div className="py-6 flex items-center justify-center gap-2 text-zinc-400 text-[11.5px]">
                              <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                              <span>جارٍ جلب الأعضاء من Supabase...</span>
                            </div>
                          ) : filteredMembers.length === 0 ? (
                            !memberLoadError && (
                              <div className="py-5 text-center text-zinc-400 text-[11px]">
                                {memberSearchQuery ? 'لا توجد نتائج تطابق بحثك' : 'لا يوجد أعضاء متاحين'}
                              </div>
                            )
                          ) : (
                            filteredMembers.map((m) => {
                              const isSelected = selectedMember?.id === m.id;
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedMember(m);
                                    setIsMemberDropdownOpen(false);
                                  }}
                                  className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer text-right ${
                                    isSelected
                                      ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                                      : 'hover:bg-zinc-100 dark:hover:bg-white/[0.04] text-[#09090B] dark:text-zinc-200'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {m.avatarUrl ? (
                                      <img
                                        src={m.avatarUrl}
                                        alt={m.displayName}
                                        className="w-6 h-6 rounded-full object-cover shrink-0"
                                      />
                                    ) : (
                                      <div className="w-6 h-6 rounded-full bg-zinc-200 dark:bg-white/10 text-[10px] font-bold flex items-center justify-center shrink-0">
                                        {m.displayName.charAt(0) || 'U'}
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <p className="text-[12px] font-bold truncate">{m.displayName}</p>
                                        {m.isSelf && (
                                          <span className="px-1.5 py-0.5 rounded-md bg-blue-500/12 text-blue-600 dark:text-blue-400 text-[9px] font-bold shrink-0">
                                            (حسابي — اختبار ذاتي)
                                          </span>
                                        )}
                                      </div>
                                      <p
                                        dir="ltr"
                                        className="text-[10px] text-zinc-400 truncate text-right"
                                      >
                                        {m.handle}
                                      </p>
                                    </div>
                                  </div>
                                  {isSelected && (
                                    <Check className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                                  )}
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Custom Test Message Input */}
                <div className="space-y-1.5">
                  <label className="text-[11.5px] font-bold text-zinc-600 dark:text-zinc-300">
                    نص رسالة الاختبار
                  </label>
                  <input
                    type="text"
                    value={testMessageText}
                    onChange={(e) => setTestMessageText(e.target.value)}
                    placeholder="رسالة اختبار من مختبر вιѕнσ ⚡"
                    className="w-full h-10 px-3 rounded-xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/80 dark:border-white/[0.08] text-[12px] text-[#09090B] dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-blue-500/50"
                  />
                </div>

                {/* Action Trigger Button */}
                <button
                  type="button"
                  onClick={handleRunDeliveryTest}
                  disabled={isTestingDelivery || !selectedMember}
                  className="w-full h-10 px-4 rounded-[14px] bg-gradient-to-r from-[#2563EB] via-[#3B82F6] to-[#60A5FA] text-white text-[12.5px] font-extrabold shadow-[0_3px_12px_rgba(59,130,246,0.3)] flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isTestingDelivery ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جارٍ الإرسال وقياس سرعة البث اللحظي...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4" />
                      <span>إرسال وقياس السرعة</span>
                    </>
                  )}
                </button>

                {/* Results Section */}
                {deliveryResult && (
                  <div className="pt-1">
                    {deliveryResult.status === 'running' && (
                      <div className="p-3.5 rounded-2xl bg-blue-500/8 border border-blue-500/20 flex items-center justify-center gap-2 text-blue-600 dark:text-blue-400 text-[12px] font-bold animate-pulse">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>جارٍ إدراج الرسالة وانتظار البث اللحظي (Realtime echo)...</span>
                      </div>
                    )}

                    {deliveryResult.status === 'success' && (
                      <div className="p-3.5 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/25 space-y-3">
                        {/* Header Status */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-extrabold text-[12.5px]">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>
                              {deliveryResult.realtimeTimedOut
                                ? 'تم الحفظ في القاعدة مع تأخر البث اللحظي ⚠️'
                                : 'تم التوصيل بنجاح وبسرعة فائقة ✅'}
                            </span>
                          </div>
                          {deliveryResult.insertedTable && (
                            <span
                              dir="ltr"
                              className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold"
                            >
                              table: {deliveryResult.insertedTable}
                            </span>
                          )}
                        </div>

                        {/* Metrics Grid */}
                        <div className="grid grid-cols-2 gap-2">
                          {/* DB Latency */}
                          <div className="p-2.5 rounded-xl bg-white/70 dark:bg-black/30 border border-emerald-500/20 text-center space-y-0.5">
                            <p className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400">
                              سرعة الحفظ (DB)
                            </p>
                            <div className="flex items-center justify-center gap-1">
                              <span
                                dir="ltr"
                                className={`px-2 py-0.5 rounded-lg text-[13px] font-black tabular-nums border ${getDeliveryLatencyBadgeClass(
                                  deliveryResult.dbLatencyMs
                                )}`}
                              >
                                {deliveryResult.dbLatencyMs !== null
                                  ? `${deliveryResult.dbLatencyMs}ms`
                                  : '--'}
                              </span>
                            </div>
                          </div>

                          {/* Realtime Latency */}
                          <div className="p-2.5 rounded-xl bg-white/70 dark:bg-black/30 border border-emerald-500/20 text-center space-y-0.5">
                            <p className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400">
                              الوصول اللحظي (Realtime)
                            </p>
                            <div className="flex items-center justify-center gap-1">
                              {deliveryResult.realtimeTimedOut ? (
                                <span
                                  dir="ltr"
                                  className="px-2 py-0.5 rounded-lg text-[11px] font-bold border bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25"
                                >
                                  تجاوز المهلة (&gt;6s)
                                </span>
                              ) : (
                                <span
                                  dir="ltr"
                                  className={`px-2 py-0.5 rounded-lg text-[13px] font-black tabular-nums border ${getDeliveryLatencyBadgeClass(
                                    deliveryResult.realtimeLatencyMs
                                  )}`}
                                >
                                  {deliveryResult.realtimeLatencyMs !== null
                                    ? `${deliveryResult.realtimeLatencyMs}ms`
                                    : '--'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Delete Test Message Button */}
                        {deliveryResult.insertedMessageId && (
                          <div className="pt-1 flex items-center justify-between gap-2 border-t border-emerald-500/15">
                            <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                              معرف الرسالة:{' '}
                              <span dir="ltr" className="font-mono text-[9.5px]">
                                {deliveryResult.insertedMessageId.slice(0, 10)}...
                              </span>
                            </p>

                            {deliveryResult.isDeleted ? (
                              <span className="text-[11px] font-bold text-zinc-400 dark:text-zinc-500 flex items-center gap-1">
                                <Check className="w-3.5 h-3.5" />
                                <span>تم حذف رسالة الاختبار</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={handleDeleteTestMessage}
                                disabled={deliveryResult.isDeleting}
                                className="px-2.5 py-1 rounded-lg bg-zinc-200/70 hover:bg-zinc-300/80 dark:bg-white/10 dark:hover:bg-white/15 text-zinc-700 dark:text-zinc-300 text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {deliveryResult.isDeleting ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3 h-3 text-rose-500" />
                                )}
                                <span>
                                  {deliveryResult.isDeleting
                                    ? 'جارٍ الحذف...'
                                    : 'حذف رسالة الاختبار'}
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {deliveryResult.status === 'error' && (
                      <div className="p-3.5 rounded-2xl bg-rose-500/[0.08] border border-rose-500/25 space-y-2 text-rose-700 dark:text-rose-300">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[12.5px] font-extrabold text-rose-600 dark:text-rose-400">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            <span>فشل إرسال الرسالة</span>
                          </div>
                          {deliveryResult.error?.code && (
                            <span
                              dir="ltr"
                              className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 font-bold"
                            >
                              Code: {deliveryResult.error.code}
                            </span>
                          )}
                        </div>

                        <div className="space-y-1">
                          <p className="text-[12px] font-bold text-rose-800 dark:text-rose-200">
                            {deliveryResult.error?.title || 'خطأ في قاعدة البيانات'}
                          </p>
                          <p className="text-[11.5px] leading-relaxed text-rose-700 dark:text-rose-300">
                            {deliveryResult.error?.diagnosis}
                          </p>
                        </div>

                        {deliveryResult.error?.rawMessage && (
                          <p
                            dir="ltr"
                            className="font-mono text-[10px] text-rose-600/80 dark:text-rose-400/80 pt-1.5 border-t border-rose-500/15 break-all text-left"
                          >
                            {deliveryResult.error.rawMessage}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Tool 1: Cinema & XP Sandbox */}
              <section className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs p-4 space-y-3.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-orange-500/12 border border-orange-500/20 text-orange-500 flex items-center justify-center shrink-0">
                    <Clapperboard className="w-[18px] h-[18px]" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[14px] font-bold text-[#09090B] dark:text-zinc-100 leading-snug">
                      سينما вιѕнσ وعداد المشاهدة
                    </h2>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      الرصيد المخزّن محلياً:{' '}
                      <span dir="ltr" className="font-bold tabular-nums text-[#09090B] dark:text-white">
                        {storedWatchXp}/30
                      </span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleFillWatchXp}
                  className="w-full h-10 px-4 rounded-[14px] bg-gradient-to-r from-[#EA580C] via-[#F97316] to-[#FB923C] text-white text-[12.5px] font-extrabold shadow-[0_3px_12px_rgba(249,115,22,0.3)] flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>تعبئة عداد المشاهدة (30/30)</span>
                </button>

                <div
                  onClick={handleToggleMockWatcher}
                  className="px-3.5 py-3 rounded-2xl bg-[#F6F6F9] dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.05] flex items-center justify-between gap-3 cursor-pointer select-none"
                >
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-bold text-[#09090B] dark:text-zinc-100">
                      محاكاة صديق في الغرفة (2x)
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      تفعيل واجهة «تشاهدان معاً الآن» ومضاعفة العداد من هاتف واحد
                    </p>
                  </div>
                  <button
                    type="button"
                    dir="ltr"
                    role="switch"
                    aria-checked={mockWatcherEnabled}
                    aria-label="محاكاة صديق في الغرفة (2x)"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleMockWatcher();
                    }}
                    className={`w-[44px] h-[24px] rounded-full p-[2px] flex items-center transition-colors duration-200 cursor-pointer shrink-0 ${
                      mockWatcherEnabled
                        ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] shadow-[0_0_12px_rgba(192,38,211,0.38)]'
                        : 'bg-zinc-300 dark:bg-white/[0.12]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none block w-5 h-5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                        mockWatcherEnabled ? 'translate-x-[20px]' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </section>

              {/* Tool 2: Points & Levels */}
              <section className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-orange-500/12 border border-orange-500/20 text-orange-500 flex items-center justify-center shrink-0">
                      <Trophy className="w-[18px] h-[18px]" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-[14px] font-bold text-[#09090B] dark:text-zinc-100 leading-snug">
                        النقاط ومستوى الحساب
                      </h2>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        تعديل مباشر لرصيد حسابك في Supabase
                      </p>
                    </div>
                  </div>
                  <LevelBadge
                    level={currentUser?.level}
                    points={currentPoints}
                    xp={currentPoints}
                    size="md"
                  />
                </div>

                <div className="px-3.5 py-2.5 rounded-2xl bg-[#F6F6F9] dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.05] flex items-center justify-between gap-2">
                  <span className="text-[12px] text-zinc-500 dark:text-zinc-400 font-medium">
                    الرصيد الحقيقي
                  </span>
                  <span
                    dir="ltr"
                    className="text-[16px] font-black tabular-nums text-[#09090B] dark:text-white"
                  >
                    {currentPoints.toLocaleString('en-US')} PTS
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-white/[0.08] overflow-hidden">
                    <div
                      style={{ width: `${levelInfo.progressPercentage}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-[#EA580C] via-[#F97316] to-[#FB923C] transition-[width] duration-300"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10.5px] text-zinc-500 dark:text-zinc-400">
                    <span>التقدم للمستوى التالي</span>
                    <span dir="ltr" className="tabular-nums font-bold">
                      {levelInfo.isMaxLevel ? 'MAX' : `${levelInfo.progressPercentage}%`}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={isUpdatingPoints}
                    onClick={() => void handleAdjustPoints('add30')}
                    className="h-9 rounded-xl bg-[#F4F4F8] dark:bg-white/[0.06] hover:bg-zinc-200/70 dark:hover:bg-white/[0.1] border border-zinc-200/80 dark:border-white/[0.07] text-[12px] font-bold text-[#09090B] dark:text-white active:scale-95 transition-transform cursor-pointer disabled:opacity-55"
                  >
                    +30 نقطة
                  </button>
                  <button
                    type="button"
                    disabled={isUpdatingPoints}
                    onClick={() => void handleAdjustPoints('add100')}
                    className="h-9 rounded-xl bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-[12px] font-bold text-white shadow-[0_2px_10px_rgba(192,38,211,0.3)] active:scale-95 transition-transform cursor-pointer disabled:opacity-55"
                  >
                    +100 نقطة
                  </button>
                  <button
                    type="button"
                    disabled={isUpdatingPoints}
                    onClick={() => void handleAdjustPoints('reset')}
                    className="h-9 rounded-xl bg-rose-500/10 hover:bg-rose-500/15 border border-rose-500/20 text-[12px] font-bold text-rose-600 dark:text-rose-400 active:scale-95 transition-transform cursor-pointer disabled:opacity-55"
                  >
                    تصفير (0)
                  </button>
                </div>
              </section>

              {/* Tool 3: AI Image Moderation */}
              <section className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] shadow-xs p-4 space-y-3.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-[18px] h-[18px]" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[14px] font-bold text-[#09090B] dark:text-zinc-100 leading-snug">
                      مختبر فحص الصور (AI Moderation)
                    </h2>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      فحص فوري للصور دون رفعها إلى التخزين أو نشرها
                    </p>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleSelectModerationImage(e)}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={isTestingModeration}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-10 px-4 rounded-[14px] bg-[#F4F4F8] dark:bg-white/[0.06] hover:bg-zinc-200/70 dark:hover:bg-white/[0.1] border border-dashed border-fuchsia-500/35 text-[#09090B] dark:text-zinc-100 text-[12.5px] font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-60"
                >
                  {isTestingModeration ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#C026D3]" />
                      <span>جاري فحص الصورة عبر الذكاء الاصطناعي...</span>
                    </>
                  ) : (
                    <>
                      <ImageIcon className="w-4 h-4 text-[#9333EA] dark:text-[#E879F9]" />
                      <span>اختيار صورة لفحص السياسة</span>
                    </>
                  )}
                </button>

                {(modPreviewUrl || modResult) && (
                  <div className="p-3 rounded-2xl bg-[#F6F6F9] dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.05] flex items-center gap-3">
                    {modPreviewUrl && (
                      <img
                        src={modPreviewUrl}
                        alt={modFileName || 'preview'}
                        className="w-14 h-14 rounded-xl object-cover border border-zinc-200/80 dark:border-white/10 shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      {modFileName && (
                        <p
                          dir="ltr"
                          className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate text-right font-mono"
                        >
                          {modFileName}
                        </p>
                      )}

                      {modResult && (
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            {modResult.safe ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>✅ مسموح بالنشر</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/12 text-rose-600 dark:text-rose-400 border border-rose-500/25">
                                <XCircle className="w-3.5 h-3.5" />
                                <span>❌ مرفوض</span>
                              </span>
                            )}
                            {modLatencyMs !== null && (
                              <span
                                dir="ltr"
                                className="text-[10px] font-semibold text-zinc-500 tabular-nums"
                              >
                                {modLatencyMs} ms
                              </span>
                            )}
                          </div>
                          {!modResult.safe && (modResult.reason_ar || modResult.reason) && (
                            <p className="text-[11.5px] text-rose-600 dark:text-rose-300 leading-snug">
                              {modResult.reason_ar || 'محتوى غير مسموح به وفق سياسة المنصة'}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* =================================================================== */}
          {/* TAB 3: LOGS (Comprehensive Real-Time Operations & Error Monitor)    */}
          {/* =================================================================== */}
          {activeTab === 'logs' && (
            <div className="space-y-3">
              {/* Live Status Header + Controls + Founder Toast Toggle */}
              <section className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.08] shadow-xs p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-500 flex items-center justify-center shrink-0">
                      <Terminal className="w-[18px] h-[18px]" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 text-[13.5px] font-extrabold text-[#09090B] dark:text-white">
                          <span className="relative flex h-2.5 w-2.5 shrink-0">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                          </span>
                          <span>مراقبة لحظية مفعّلة</span>
                        </span>
                        <span
                          dir="ltr"
                          className="px-2 py-0.5 rounded-full text-[10.5px] font-extrabold bg-zinc-100 dark:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 tabular-nums border border-zinc-200/70 dark:border-white/[0.08]"
                        >
                          {errorLogs.length}/100
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                        رصد تلقائي للشبكة، Supabase، الوسائط والـ 3D، وأخطاء النظام
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyLogs()}
                      disabled={errorLogs.length === 0}
                      className="h-8 px-3 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[11.5px] font-bold shadow-[0_2px_10px_rgba(192,38,211,0.28)] flex items-center gap-1.5 active:scale-95 transition-transform cursor-pointer disabled:opacity-45"
                    >
                      {logsCopied ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>نسخ التقرير الكامل</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearErrorLogs}
                      disabled={errorLogs.length === 0}
                      className="h-8 px-2.5 rounded-full bg-rose-500/10 hover:bg-rose-500/15 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[11.5px] font-bold flex items-center gap-1 active:scale-95 transition-transform cursor-pointer disabled:opacity-45"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>مسح</span>
                    </button>
                  </div>
                </div>

                {/* Founder-Only Live Error Toast Toggle */}
                <div
                  onClick={handleToggleLiveToast}
                  className="px-3.5 py-2.5 rounded-2xl bg-[#F6F6F9] dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.06] flex items-center justify-between gap-3 cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Bell className="w-4 h-4 text-rose-500 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[12px] font-bold text-[#09090B] dark:text-zinc-100 truncate">
                        التنبيه اللحظي العائم (Live Error Toast)
                      </p>
                      <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400 truncate">
                        إظهار شريط تنبيه علوي فوري للمؤسس عند فشل أي عملية داخل التطبيق
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    dir="ltr"
                    role="switch"
                    aria-checked={liveToastEnabled}
                    aria-label="التنبيه اللحظي العائم"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleLiveToast();
                    }}
                    className={`w-[44px] h-[24px] rounded-full p-[2px] flex items-center transition-colors duration-200 cursor-pointer shrink-0 ${
                      liveToastEnabled
                        ? 'bg-gradient-to-r from-[#E11D48] via-[#EC4899] to-[#A855F7] shadow-[0_0_12px_rgba(236,72,153,0.35)]'
                        : 'bg-zinc-300 dark:bg-white/[0.12]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none block w-5 h-5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                        liveToastEnabled ? 'translate-x-[20px]' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Category Filter Pills */}
                <div
                  className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
                  style={{ scrollbarWidth: 'none' }}
                >
                  {(
                    [
                      { id: 'all', label: 'الكل', count: logCounts.all },
                      { id: 'network', label: 'الشبكة و Supabase', count: logCounts.network },
                      { id: 'runtime', label: 'النظام (JS)', count: logCounts.runtime },
                      { id: 'media', label: 'الوسائط والـ 3D', count: logCounts.media },
                    ] as const
                  ).map((pill) => {
                    const active = logFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setLogFilter(pill.id)}
                        className={`h-8 px-3 rounded-full text-[11.5px] font-bold flex items-center gap-1.5 shrink-0 border transition-all cursor-pointer ${
                          active
                            ? 'bg-[#09090B] dark:bg-white text-white dark:text-[#09090B] border-transparent shadow-xs'
                            : 'bg-zinc-100 dark:bg-white/[0.05] text-zinc-600 dark:text-zinc-300 border-zinc-200/80 dark:border-white/[0.08] hover:bg-zinc-200/70 dark:hover:bg-white/[0.1]'
                        }`}
                      >
                        <span>{pill.label}</span>
                        <span
                          dir="ltr"
                          className={`px-1.5 py-0.2 rounded-full text-[10px] font-black tabular-nums ${
                            active
                              ? 'bg-white/20 dark:bg-black/15 text-current'
                              : 'bg-zinc-200/90 dark:bg-white/[0.08] text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {pill.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Rich Error Cards List */}
              {filteredLogs.length === 0 ? (
                <div className="rounded-[22px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.07] py-12 px-4 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500/80" />
                  <p className="text-[13px] font-bold text-[#09090B] dark:text-white">
                    {errorLogs.length === 0
                      ? 'لا توجد أخطاء أو إخفاقات مرصودة حتى الآن ✨'
                      : 'لا توجد سجلات ضمن هذا التصنيف'}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    أي فشل في الشبكة أو Supabase أو الوسائط أو النظام سيظهر هنا فوراً مع تشخيصه بالعربية.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredLogs.map((entry) => {
                    const isExpanded = Boolean(expandedLogIds[entry.id]);
                    const isNetwork = entry.category === 'network';
                    const isMedia = entry.category === 'media';

                    const categoryBadge = isNetwork
                      ? {
                          label: entry.source === 'REALTIME' ? 'Realtime' : 'شبكة / Supabase',
                          Icon: Globe,
                          cls: 'bg-sky-500/12 text-sky-600 dark:text-sky-300 border-sky-500/25',
                        }
                      : isMedia
                        ? {
                            label: 'وسائط / 3D',
                            Icon: Film,
                            cls: 'bg-amber-500/12 text-amber-600 dark:text-amber-300 border-amber-500/25',
                          }
                        : {
                            label: `النظام (${entry.source})`,
                            Icon: Cpu,
                            cls: 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/25',
                          };

                    const CatIcon = categoryBadge.Icon;
                    const metricParts = [
                      entry.status ? String(entry.status) : '',
                      entry.durationMs !== undefined ? `${entry.durationMs}ms` : '',
                    ].filter(Boolean);

                    return (
                      <article
                        key={entry.id}
                        className="rounded-[20px] bg-white dark:bg-[#0B0B0F] border border-zinc-200/80 dark:border-white/[0.08] p-3.5 space-y-2.5 shadow-xs"
                      >
                        {/* Top Metadata Row */}
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-extrabold border ${categoryBadge.cls}`}
                            >
                              <CatIcon className="w-3 h-3" />
                              <span>{categoryBadge.label}</span>
                            </span>

                            {metricParts.length > 0 && (
                              <span
                                dir="ltr"
                                className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums bg-rose-500/10 text-rose-600 dark:text-rose-300 border border-rose-500/20"
                              >
                                {metricParts.join(' • ')}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              dir="ltr"
                              className="text-[10.5px] font-mono font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums"
                            >
                              {entry.timestamp}
                            </span>

                            <button
                              type="button"
                              onClick={() => void handleCopySingleLog(entry)}
                              className="h-7 px-2.5 rounded-full bg-zinc-100 dark:bg-white/[0.07] hover:bg-zinc-200/80 dark:hover:bg-white/[0.14] border border-zinc-200/70 dark:border-white/[0.08] text-[10.5px] font-bold text-zinc-700 dark:text-zinc-200 flex items-center gap-1 cursor-pointer active:scale-95 transition-transform"
                            >
                              {copiedLogId === entry.id ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-500" />
                                  <span>تم النسخ</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>نسخ</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Operation Name */}
                        <div className="flex items-center justify-between gap-2">
                          <p
                            dir="ltr"
                            className="text-[12px] font-extrabold text-[#09090B] dark:text-white truncate text-right"
                          >
                            {entry.operation}
                          </p>
                          {entry.errorCode && (
                            <span
                              dir="ltr"
                              className="px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold bg-zinc-100 dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300 shrink-0"
                            >
                              {entry.errorCode}
                            </span>
                          )}
                        </div>

                        {/* Highlighted Arabic Diagnosis Line */}
                        <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300 flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <p className="text-[11.5px] font-bold leading-snug">
                            السبب المحتمل: {entry.arabicReason}
                          </p>
                        </div>

                        {/* Raw Error Summary + Expandable Technical Details Toggle */}
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedLogIds((prev) => ({
                                ...prev,
                                [entry.id]: !prev[entry.id],
                              }))
                            }
                            className="w-full px-3 py-2 rounded-xl bg-[#F6F6F9] dark:bg-white/[0.04] border border-zinc-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2 text-right cursor-pointer hover:bg-zinc-200/50 dark:hover:bg-white/[0.07] transition-colors"
                          >
                            <span
                              dir="ltr"
                              className="text-[11px] font-mono text-zinc-700 dark:text-zinc-300 truncate flex-1 text-left"
                            >
                              {entry.rawMessage}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-zinc-500 dark:text-zinc-400 shrink-0">
                              <span>{isExpanded ? 'إخفاء التفاصيل' : 'التفاصيل التقنية'}</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </span>
                          </button>

                          {isExpanded && (
                            <div
                              dir="ltr"
                              className="rounded-xl bg-[#0B0B10] border border-zinc-800/90 p-3 font-mono text-[10.5px] leading-relaxed text-zinc-300 space-y-1.5 break-all text-left overflow-x-auto"
                            >
                              <div>
                                <span className="text-zinc-500">Message: </span>
                                <span className="text-zinc-100">{entry.rawMessage}</span>
                              </div>
                              {entry.errorCode && (
                                <div>
                                  <span className="text-zinc-500">Code: </span>
                                  <span className="text-amber-300">{entry.errorCode}</span>
                                </div>
                              )}
                              {entry.url && (
                                <div>
                                  <span className="text-zinc-500">URL: </span>
                                  <span className="text-sky-300">{entry.url}</span>
                                </div>
                              )}
                              {entry.detail && (
                                <pre className="whitespace-pre-wrap text-[10px] text-zinc-400 pt-1.5 border-t border-white/[0.08] font-mono">
                                  {entry.detail}
                                </pre>
                              )}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Subtle Dev Footer */}
          <footer className="pt-2 flex items-center justify-center gap-1.5 text-[11px] text-zinc-500 select-none">
            <FlaskConical className="w-3.5 h-3.5 text-[#C026D3]" />
            <span dir="ltr">{DEV_QA_EMAIL} · Standalone QA Sandbox</span>
          </footer>
        </main>
      </div>
    </div>
  );
};

export default DevLabPage;
