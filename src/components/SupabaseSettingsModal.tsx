import React, { useState } from 'react';
import { useEva } from '../context/EvaContext';
import { testSupabaseConnection, SUPABASE_SQL_MIGRATION } from '../lib/supabase';
import {
  Database,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  RefreshCw,
  ExternalLink,
  Save,
  X,
  Terminal,
} from 'lucide-react';

export const SupabaseSettingsModal: React.FC = () => {
  const { isSupabaseModalOpen, setIsSupabaseModalOpen, supabaseConfig, saveConfig, showToast } = useEva();

  const [url, setUrl] = useState(supabaseConfig.url || '');
  const [anonKey, setAnonKey] = useState(supabaseConfig.anonKey || '');
  const [mode, setMode] = useState<'live' | 'sandbox'>(supabaseConfig.mode || 'sandbox');

  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  if (!isSupabaseModalOpen) return null;

  const handleTest = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await testSupabaseConnection(url.trim(), anonKey.trim());
      setTestResult(res);
      if (res.success) {
        showToast('نجح فحص الاتصال بـ Supabase!', res.message, 'success');
      } else {
        showToast('تعذر الاتصال بـ Supabase', res.message, 'error');
      }
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveConfig(url.trim(), anonKey.trim(), mode);
    setIsSupabaseModalOpen(false);
  };

  const handleCopySql = () => {
    navigator.clipboard?.writeText(SUPABASE_SQL_MIGRATION);
    setCopiedSql(true);
    showToast('تم نسخ كود SQL!', 'الصق الكود في Supabase SQL Editor واضغط Run', 'success');
    setTimeout(() => setCopiedSql(false), 3000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
      <div className="w-full max-w-xl glass-card rounded-3xl p-5 sm:p-6 border border-violet-500/30 bg-[#0E0C1E] shadow-2xl space-y-4 animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-violet-500/20">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-400" />
            <div>
              <h3 className="text-sm font-bold text-white">إعدادات قاعدة بيانات Supabase</h3>
              <p className="text-[10px] text-slate-400">ربط مشروعك السحابي لحفظ المستخدمين والمنشورات مباشرة</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsSupabaseModalOpen(false)}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {/* Mode Switch */}
          <div>
            <label className="block text-slate-300 font-semibold mb-1.5">وضع التشغيل:</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('sandbox')}
                className={`p-2.5 rounded-xl border text-start transition-all ${
                  mode === 'sandbox'
                    ? 'bg-violet-950/60 border-violet-500 text-white font-bold'
                    : 'bg-[#0A0814] border-violet-500/15 text-slate-400 hover:text-slate-200'
                }`}
              >
                <div>الوضع التجريبي (Sandbox)</div>
                <div className="text-[10px] text-slate-400 font-normal mt-0.5">حفظ التغييرات محلياً وبسرعة فائقة</div>
              </button>

              <button
                type="button"
                onClick={() => setMode('live')}
                className={`p-2.5 rounded-xl border text-start transition-all ${
                  mode === 'live'
                    ? 'bg-blue-950/60 border-blue-500 text-white font-bold'
                    : 'bg-[#0A0814] border-violet-500/15 text-slate-400 hover:text-slate-200'
                }`}
              >
                <div>اتصال حي بـ Supabase</div>
                <div className="text-[10px] text-slate-400 font-normal mt-0.5">مزامنة سحابية حقيقية مع الجداول</div>
              </button>
            </div>
          </div>

          {/* Project URL */}
          <div>
            <label className="block text-slate-300 font-semibold mb-1">
              عنوان URL للمشروع (Project URL):
            </label>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://xyzabcdefgh.supabase.co"
              className="w-full bg-[#080712] border border-violet-500/20 focus:border-violet-500/60 rounded-xl p-2.5 text-white placeholder:text-slate-600 focus:outline-none font-mono text-xs"
            />
          </div>

          {/* Anon Key */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-slate-300 font-semibold flex items-center gap-1.5">
                <span>المفتاح العام (Anon Key):</span>
                <span className="text-[9px] font-mono bg-violet-950 text-violet-300 px-1.5 py-0.2 rounded border border-violet-500/30">
                  VITE_SUPABASE_ANON_KEY
                </span>
              </label>
            </div>
            <input
              type="password"
              value={anonKey}
              onChange={(e) => setAnonKey(e.target.value)}
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
              className="w-full bg-[#080712] border border-violet-500/20 focus:border-violet-500/60 rounded-xl p-2.5 text-white placeholder:text-slate-600 focus:outline-none font-mono text-xs"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">
              تجد المفتاح في Supabase &gt; Project Settings &gt; API &gt; anon / public key.
            </span>
          </div>

          {/* Test Feedback */}
          {testResult && (
            <div
              className={`p-3 rounded-xl border text-xs leading-relaxed ${
                testResult.success
                  ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-200'
                  : 'bg-rose-950/40 border-rose-500/50 text-rose-200'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold mb-1">
                {testResult.success ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <AlertCircle className="w-4 h-4 text-rose-400" />}
                <span>{testResult.success ? 'النتيجة: متصل بنجاح' : 'النتيجة: تعذر الاتصال'}</span>
              </div>
              <p className="text-[11px] opacity-90">{testResult.message}</p>
            </div>
          )}

          {/* Buttons */}
          <div className="flex items-center justify-between pt-2 border-t border-violet-500/15">
            <button
              type="button"
              disabled={isTesting || !url.trim()}
              onClick={handleTest}
              className="px-3.5 py-2 rounded-xl bg-[#121024] border border-violet-500/20 hover:border-violet-500/50 text-slate-300 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
              <span>{isTesting ? 'جاري الفحص...' : 'فحص الاتصال (Test)'}</span>
            </button>

            <button
              type="submit"
              className="px-5 py-2 rounded-xl gradient-neon text-white font-bold text-xs shadow-md"
            >
              حفظ الإعدادات
            </button>
          </div>
        </form>

        {/* SQL Schema Generator Box */}
        <div className="pt-3 border-t border-violet-500/20 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
              <Terminal className="w-4 h-4 text-pink-400" />
              <span>كود إنشاء جداول قاعدة البيانات (SQL Schema):</span>
            </span>
            <button
              type="button"
              onClick={handleCopySql}
              className="px-2.5 py-1 rounded-lg bg-violet-950/60 hover:bg-violet-900 border border-violet-500/30 text-violet-300 text-[11px] font-semibold flex items-center gap-1"
            >
              {copiedSql ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedSql ? 'تم النسخ!' : 'نسخ كود SQL'}</span>
            </button>
          </div>

          <pre className="p-3 bg-[#080712] border border-violet-500/15 rounded-xl text-[10px] font-mono text-slate-300 max-h-36 overflow-x-auto select-all">
            {SUPABASE_SQL_MIGRATION}
          </pre>
        </div>
      </div>
    </div>
  );
};
