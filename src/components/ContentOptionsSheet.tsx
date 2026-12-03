import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Trash2,
  ShieldAlert,
  Link2,
  ChevronRight,
  CheckCircle2,
  EyeOff,
  Loader2,
  AlertTriangle,
  X,
} from 'lucide-react';
import { getSupabaseClient, supabase as defaultSupabase } from '../lib/supabase';
import {
  canDeleteContent,
  isFounderOrAdminUser,
  isStrictContentOwner,
  permanentlyDeletePost,
  permanentlyDeleteReel,
} from '../lib/permanentDelete';
import { useEva } from '../context/EvaContext';

export type ContentTargetType = 'post' | 'reel';

export const REPORT_REASONS = [
  'محتوى غير لائق أو خادش للحياء',
  'تنمّر أو مضايقة أو خطاب كراهية',
  'محتوى مزعج أو احتيالي (سبام)',
  'عنف أو محتوى خطير',
  'معلومات مضللة أو انتحال شخصية',
  'انتهاك حقوق أو سبب آخر',
] as const;

const SESSION_REPORTED_KEY = 'bisho_session_reported_targets_v1';
const SESSION_HIDDEN_KEY = 'bisho_session_hidden_targets_v1';

const sessionReportedSet = new Set<string>();
const sessionHiddenSet = new Set<string>();

function hydrateSessionSets(): void {
  try {
    const rawRep = sessionStorage.getItem(SESSION_REPORTED_KEY);
    if (rawRep) {
      const arr = JSON.parse(rawRep);
      if (Array.isArray(arr)) arr.forEach((k) => k && sessionReportedSet.add(String(k)));
    }
    const rawHid = sessionStorage.getItem(SESSION_HIDDEN_KEY);
    if (rawHid) {
      const arr = JSON.parse(rawHid);
      if (Array.isArray(arr)) arr.forEach((k) => k && sessionHiddenSet.add(String(k)));
    }
  } catch {
    // ignore storage errors
  }
}

hydrateSessionSets();

export function hasReportedInSession(targetType: ContentTargetType, targetId: string): boolean {
  hydrateSessionSets();
  return sessionReportedSet.has(`${targetType}:${String(targetId).trim()}`);
}

function markReportedInSession(targetType: ContentTargetType, targetId: string): void {
  const key = `${targetType}:${String(targetId).trim()}`;
  sessionReportedSet.add(key);
  try {
    sessionStorage.setItem(SESSION_REPORTED_KEY, JSON.stringify(Array.from(sessionReportedSet)));
  } catch {
    // ignore
  }
}

export function isItemHiddenInSession(targetId: string | number | null | undefined): boolean {
  const clean = String(targetId || '').trim();
  if (!clean) return false;
  hydrateSessionSets();
  return sessionHiddenSet.has(clean);
}

export function markItemHiddenInSession(targetId: string | number): void {
  const clean = String(targetId || '').trim();
  if (!clean) return;
  sessionHiddenSet.add(clean);
  try {
    sessionStorage.setItem(SESSION_HIDDEN_KEY, JSON.stringify(Array.from(sessionHiddenSet)));
  } catch {
    // ignore
  }
  window.dispatchEvent(
    new CustomEvent('bisho_item_hidden', { detail: { id: clean, postId: clean, reelId: clean } })
  );
}

export interface ContentOptionsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  targetType: ContentTargetType;
  item: any;
  currentUser: any;
  supabaseConfig?: any;
  authorId?: string | null;
  authorUsername?: string;
  mediaUrl?: string | null;
  captionText?: string;
  shareUrl?: string;
  onDeleted?: (deletedId: string) => void;
  onHidden?: (hiddenId: string) => void;
  onToast?: (title: string, description?: string, type?: 'success' | 'error' | 'info') => void;
}

type SheetStep = 'actions' | 'report' | 'report_success' | 'confirm_delete';

export const ContentOptionsSheet: React.FC<ContentOptionsSheetProps> = ({
  isOpen,
  onClose,
  targetType,
  item,
  currentUser,
  supabaseConfig,
  authorId,
  authorUsername,
  mediaUrl,
  captionText,
  shareUrl,
  onDeleted,
  onHidden,
  onToast,
}) => {
  const eva = useEva();
  const [step, setStep] = useState<SheetStep>('actions');
  const [selectedReason, setSelectedReason] = useState<string>('');
  const [reportDetails, setReportDetails] = useState<string>('');
  const [isSubmittingReport, setIsSubmittingReport] = useState<boolean>(false);
  const [reportError, setReportError] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  const itemId = String(item?.id || '').trim();
  const isOwner = isStrictContentOwner(currentUser?.id, item);
  const isStaff = isFounderOrAdminUser(currentUser);
  const canDelete = canDeleteContent(currentUser, item);
  const alreadyReported = Boolean(itemId && hasReportedInSession(targetType, itemId));

  // Reset internal view whenever sheet opens or closes
  useEffect(() => {
    if (isOpen) {
      setStep('actions');
      setSelectedReason('');
      setReportDetails('');
      setReportError('');
      setIsSubmittingReport(false);
      setIsDeleting(false);
    }
  }, [isOpen, itemId]);

  // Escape key closes sheet cleanly (when not busy)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmittingReport && !isDeleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSubmittingReport, isDeleting, onClose]);

  const handleCopyLink = useCallback(() => {
    const resolvedShareUrl =
      shareUrl ||
      `${window.location.origin}/?${targetType === 'reel' ? 'reel' : 'post'}=${encodeURIComponent(itemId)}`;
    try {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(resolvedShareUrl);
      }
    } catch {
      // ignore clipboard failures
    }
    onToast?.(
      targetType === 'reel' ? 'تم نسخ رابط Bishot' : 'تم نسخ رابط المنشور',
      undefined,
      'success'
    );
    onClose();
  }, [shareUrl, targetType, itemId, onToast, onClose]);

  const handleOpenReportStep = useCallback(() => {
    if (!currentUser?.id) {
      onClose();
      eva?.requireAuth?.(
        targetType === 'reel'
          ? 'سجّل دخولك للإبلاغ عن هذا الـ Bishot'
          : 'سجّل دخولك للإبلاغ عن المحتوى'
      );
      return;
    }
    if (alreadyReported) {
      onToast?.('لقد أرسلت بلاغاً عن هذا المحتوى بالفعل في هذه الجلسة', undefined, 'info');
      onClose();
      return;
    }
    setReportError('');
    setStep('report');
  }, [currentUser?.id, alreadyReported, onToast, onClose, eva]);

  const handleSubmitReport = useCallback(async () => {
    if (!selectedReason || isSubmittingReport || !itemId) return;
    if (!currentUser?.id) {
      setReportError('يرجى تسجيل الدخول لإرسال البلاغ');
      return;
    }
    if (hasReportedInSession(targetType, itemId)) {
      setReportError('لقد قمت بالإبلاغ عن هذا المحتوى مسبقاً في هذه الجلسة');
      return;
    }

    setIsSubmittingReport(true);
    setReportError('');

    const cleanReporterUsername =
      String(currentUser?.username || currentUser?.handle || 'مستخدم')
        .trim()
        .replace(/^@+/, '') || 'مستخدم';

    const resolvedTargetUserId = String(
      authorId ||
        item?.user_id ||
        item?.author_id ||
        item?.authorId ||
        item?.creator_id ||
        item?.author?.id ||
        item?.user?.id ||
        ''
    ).trim();

    const cleanTargetUsername =
      String(
        authorUsername ||
          item?.author?.username ||
          item?.user?.username ||
          item?.username ||
          'مستخدم'
      )
        .trim()
        .replace(/^@+/, '') || 'مستخدم';

    const resolvedMediaUrl = String(
      mediaUrl ||
        item?.video_url ||
        item?.videoUrl ||
        item?.media_url ||
        item?.mediaUrl ||
        item?.image_url ||
        item?.imageUrl ||
        ''
    ).trim();

    const resolvedCaption = String(
      captionText ?? item?.caption ?? item?.content ?? item?.description ?? ''
    )
      .trim()
      .slice(0, 500);

    const trimmedDetails = reportDetails.trim().slice(0, 500);

    const payload = {
      reporter_id: String(currentUser.id),
      reporter_username: cleanReporterUsername,
      target_type: targetType,
      target_id: itemId,
      target_user_id: resolvedTargetUserId || null,
      target_username: cleanTargetUsername,
      media_url: resolvedMediaUrl || null,
      caption_snapshot: resolvedCaption,
      reason: selectedReason,
      details: trimmedDetails || null,
      status: 'open',
    };

    try {
      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!client) {
        throw new Error('تعذر الاتصال بقاعدة البيانات حالياً');
      }

      const { data: insertedData, error } = await client
        .from('reports')
        .insert(payload)
        .select()
        .maybeSingle();

      if (error) {
        // Fallback insert without .select() in case RLS allows INSERT but restricts SELECT for non-admins
        const retryRes = await client.from('reports').insert(payload);
        if (retryRes.error) {
          console.error('[ContentOptionsSheet] public.reports insert failed:', retryRes.error);
          throw new Error(retryRes.error.message || 'تعذر حفظ البلاغ، حاول مجدداً');
        }
      }

      markReportedInSession(targetType, itemId);

      // Notify Founder/Admin Console in real time if open
      window.dispatchEvent(
        new CustomEvent('bisho_report_created', {
          detail: insertedData || { ...payload, id: `rep_${Date.now()}`, created_at: new Date().toISOString() },
        })
      );

      setStep('report_success');
    } catch (err: any) {
      setReportError(err?.message || 'حدث خطأ أثناء إرسال البلاغ، حاول مجدداً');
    } finally {
      setIsSubmittingReport(false);
    }
  }, [
    selectedReason,
    isSubmittingReport,
    itemId,
    currentUser,
    targetType,
    authorId,
    authorUsername,
    mediaUrl,
    captionText,
    item,
    reportDetails,
    supabaseConfig,
  ]);

  const handleConfirmDelete = useCallback(async () => {
    if (!canDelete || !currentUser?.id || !itemId || isDeleting) return;
    setIsDeleting(true);

    try {
      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      const result =
        targetType === 'reel'
          ? await permanentlyDeleteReel({
              supabase: client,
              reelId: itemId,
              currentUserId: String(currentUser.id),
              reel: item,
              allowAdminOverride: isStaff,
            })
          : await permanentlyDeletePost({
              supabase: client,
              postId: itemId,
              currentUserId: String(currentUser.id),
              post: item,
              allowAdminOverride: isStaff,
            });

      if (!result.ok) {
        onToast?.(result.errorMessage || 'تعذر الحذف، حاول مجدداً', undefined, 'error');
        setIsDeleting(false);
        return;
      }

      onDeleted?.(itemId);
      onToast?.('تم الحذف بنجاح', undefined, 'success');
      onClose();
    } catch (err: any) {
      console.error('[ContentOptionsSheet] Delete error:', err);
      onToast?.('تعذر الحذف، حاول مجدداً', undefined, 'error');
    } finally {
      setIsDeleting(false);
    }
  }, [
    canDelete,
    currentUser?.id,
    itemId,
    isDeleting,
    supabaseConfig,
    targetType,
    item,
    isStaff,
    onDeleted,
    onToast,
    onClose,
  ]);

  const handleHideTemporarily = useCallback(() => {
    if (!itemId) return;
    markItemHiddenInSession(itemId);
    onHidden?.(itemId);
    onToast?.('تم إخفاء المحتوى من شاشتك مؤقتاً', undefined, 'info');
    onClose();
  }, [itemId, onHidden, onToast, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const deleteLabel = targetType === 'reel' ? 'حذف Bishot' : 'حذف المنشور';
  const reportActionLabel =
    targetType === 'reel' ? 'إبلاغ عن هذا الـ Bishot' : 'إبلاغ عن المحتوى';
  const reportHeadingLabel =
    targetType === 'reel' ? 'لماذا تُبلغ عن هذا الـ Bishot؟' : 'لماذا تُبلغ عن هذا المحتوى؟';
  const deleteConfirmHeading =
    targetType === 'reel'
      ? 'هل أنت متأكد من حذف هذا الـ Bishot نهائياً؟'
      : 'هل أنت متأكد من الحذف النهائي؟';

  const sheetContent = (
    <div
      dir="rtl"
      onClick={(e) => {
        e.stopPropagation();
        if (!isSubmittingReport && !isDeleting) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[130] bg-black/65 backdrop-blur-[3px] flex items-end justify-center animate-in fade-in duration-150"
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[#121216] border-t border-white/10 rounded-t-3xl shadow-[0_-16px_60px_rgba(0,0,0,0.85)] px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-white animate-in slide-in-from-bottom duration-200 max-h-[86vh] overflow-y-auto no-scrollbar"
      >
        {/* Top Drag Handle */}
        <div className="w-10 h-1.5 rounded-full bg-white/20 mx-auto mb-4" />

        {/* ==================== STEP 1: MAIN ACTIONS ==================== */}
        {step === 'actions' && (
          <div className="space-y-2.5">
            {canDelete && (
              <button
                type="button"
                onClick={() => setStep('confirm_delete')}
                className="w-full min-h-[52px] px-4 rounded-2xl bg-rose-500/10 hover:bg-rose-500/15 active:scale-[0.99] border border-rose-500/20 text-rose-400 flex items-center justify-between transition-all cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-rose-500/15 flex items-center justify-center">
                    <Trash2 className="w-[18px] h-[18px] text-rose-400" />
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-rose-300">{deleteLabel}</div>
                    {!isOwner && isStaff && (
                      <div className="text-[11px] text-rose-400/75">إجراء إداري فوري</div>
                    )}
                  </div>
                </div>
              </button>
            )}

            {!isOwner && (
              <button
                type="button"
                onClick={handleOpenReportStep}
                disabled={alreadyReported}
                className={`w-full min-h-[52px] px-4 rounded-2xl border flex items-center justify-between transition-all ${
                  alreadyReported
                    ? 'bg-white/[0.03] border-white/[0.06] text-zinc-500 cursor-not-allowed'
                    : 'bg-red-500/10 hover:bg-red-500/15 active:scale-[0.99] border-red-500/20 text-red-400 cursor-pointer'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                      alreadyReported ? 'bg-white/[0.05]' : 'bg-red-500/15'
                    }`}
                  >
                    <ShieldAlert
                      className={`w-[18px] h-[18px] ${
                        alreadyReported ? 'text-zinc-500' : 'text-red-400'
                      }`}
                    />
                  </div>
                  <div className="text-right">
                    <div
                      className={`text-sm font-bold ${
                        alreadyReported ? 'text-zinc-500' : 'text-red-300'
                      }`}
                    >
                      {alreadyReported ? 'تم الإبلاغ عن هذا المحتوى مسبقاً' : reportActionLabel}
                    </div>
                  </div>
                </div>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyLink}
              className="w-full min-h-[52px] px-4 rounded-2xl bg-white/[0.05] hover:bg-white/[0.09] active:scale-[0.99] border border-white/[0.08] text-zinc-100 flex items-center justify-between transition-all cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/[0.07] flex items-center justify-center">
                  <Link2 className="w-[18px] h-[18px] text-zinc-300" />
                </div>
                <span className="text-sm font-semibold">نسخ الرابط</span>
              </div>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[46px] mt-1 rounded-2xl bg-transparent hover:bg-white/[0.04] text-zinc-400 hover:text-zinc-200 text-sm font-semibold transition-colors cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        )}

        {/* ==================== STEP 2: REPORT REASONS ==================== */}
        {step === 'report' && (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <button
                type="button"
                onClick={() => !isSubmittingReport && setStep('actions')}
                aria-label="رجوع"
                className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.1] flex items-center justify-center text-zinc-200 active:scale-90 transition cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
              <h3 className="text-[15px] font-bold text-white">{reportHeadingLabel}</h3>
              <button
                type="button"
                onClick={() => !isSubmittingReport && onClose()}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.1] flex items-center justify-center text-zinc-400 active:scale-90 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {REPORT_REASONS.map((reason) => {
                const isSelected = selectedReason === reason;
                return (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setSelectedReason(reason)}
                    disabled={isSubmittingReport}
                    className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-2xl border text-right flex items-center justify-between gap-3 transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-red-500/15 border-red-400/50 text-white'
                        : 'bg-white/[0.03] hover:bg-white/[0.06] border-white/[0.07] text-zinc-200'
                    }`}
                  >
                    <span className="text-[13px] font-medium leading-snug">{reason}</span>
                    <span
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                        isSelected ? 'border-red-400 bg-red-500' : 'border-zinc-600'
                      }`}
                    >
                      {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                    </span>
                  </button>
                );
              })}
            </div>

            <div>
              <textarea
                rows={2}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                disabled={isSubmittingReport}
                maxLength={400}
                placeholder="تفاصيل إضافية (اختياري)..."
                className="w-full rounded-2xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30 resize-none transition"
              />
            </div>

            {reportError && (
              <div className="px-3.5 py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{reportError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleSubmitReport()}
              disabled={!selectedReason || isSubmittingReport}
              className="w-full h-12 rounded-2xl bg-red-600 hover:bg-red-500 disabled:bg-white/10 disabled:text-zinc-500 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
            >
              {isSubmittingReport ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري إرسال البلاغ...</span>
                </>
              ) : (
                <span>إرسال البلاغ</span>
              )}
            </button>
          </div>
        )}

        {/* ==================== STEP 3: REPORT SUCCESS ==================== */}
        {step === 'report_success' && (
          <div className="py-3 px-2 text-center flex flex-col items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <CheckCircle2 className="w-9 h-9 text-emerald-400" />
            </div>

            <div className="space-y-1.5 max-w-xs">
              <h3 className="text-base font-bold text-white">شكراً لمساعدتك</h3>
              <p className="text-xs leading-relaxed text-zinc-300">
                تم استلام بلاغك بنجاح، ستتم مراجعته من قِبل الإدارة
              </p>
            </div>

            <div className="w-full flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={handleHideTemporarily}
                className="w-full h-12 rounded-2xl bg-white/[0.08] hover:bg-white/[0.12] border border-white/10 text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition cursor-pointer"
              >
                <EyeOff className="w-4 h-4 text-zinc-300" />
                <span>إخفاء هذا المحتوى من شاشتي</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="w-full h-11 rounded-2xl bg-transparent hover:bg-white/[0.05] text-zinc-400 hover:text-white text-sm font-semibold transition cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        )}

        {/* ==================== STEP 4: DELETE CONFIRMATION CARD ==================== */}
        {step === 'confirm_delete' && (
          <div className="py-2 px-1 text-center flex flex-col items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/25 flex items-center justify-center">
              <Trash2 className="w-7 h-7 text-rose-400" />
            </div>

            <div className="space-y-1.5 max-w-xs">
              <h3 className="text-base font-bold text-white">{deleteConfirmHeading}</h3>
              <p className="text-xs leading-relaxed text-zinc-400">
                لا يمكن التراجع عن هذا الإجراء
              </p>
            </div>

            <div className="w-full grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={isDeleting}
                className="h-12 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-600/25 active:scale-[0.98] transition disabled:opacity-60 cursor-pointer"
              >
                {isDeleting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <span>حذف نهائياً</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => !isDeleting && setStep('actions')}
                disabled={isDeleting}
                className="h-12 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-zinc-200 font-semibold text-sm flex items-center justify-center active:scale-[0.98] transition disabled:opacity-50 cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(sheetContent, document.body);
};

export default ContentOptionsSheet;
