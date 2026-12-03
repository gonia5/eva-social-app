import React, { useState, useRef, useEffect } from 'react';
import { Camera, User, Plus, Trash2, Loader2, AlertCircle } from 'lucide-react';
import { uploadImageToCloudinary } from '../services/cloudinaryService';
import { supabase, saveStoredSessionUser } from '../lib/supabase';
import { syncAuthSessionMetadata } from '../lib/profileSync';
import { useEva } from '../context/EvaContext';
import { PLANET_LOGO_SRC } from './EvaLogo';
import {
  upsertProfileWithEmail,
  isOfficialEvaEmail,
  dispatchOfficialEvaProfileUpdate,
} from '../context/EvaProfileContext';
import {
  moderateMediaBeforeUpload,
  MEDIA_MODERATION_CHECKING_LABEL,
} from '../lib/mediaModeration';
import { validateMediaFile, safeRevokeObjectUrl } from '../lib/security';

interface AvatarSetupScreenProps {
  currentUser?: any;
  onComplete?: () => void;
}

export const AvatarSetupScreen: React.FC<AvatarSetupScreenProps> = ({
  currentUser: propUser,
  onComplete,
}) => {
  const { currentUser: contextUser, setCurrentUser, showToast } = useEva();
  const activeUser = propUser || contextUser;

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(
    activeUser?.avatar || activeUser?.avatarUrl || null
  );
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isCheckingModeration, setIsCheckingModeration] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const currentUrl = previewUrl;
    return () => {
      safeRevokeObjectUrl(currentUrl);
    };
  }, [previewUrl]);

  const triggerFilePicker = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const validation = validateMediaFile(file, 'image');
      if (!validation.valid) {
        setErrorMsg(validation.error || 'يرجى اختيار ملف صورة صالحة');
        e.target.value = '';
        return;
      }
      setErrorMsg(null);
      setIsCheckingModeration(true);
      const modResult = await moderateMediaBeforeUpload(file, 'avatar');
      setIsCheckingModeration(false);
      if (modResult.decision !== 'approve') {
        handleRemovePhoto();
        setErrorMsg(modResult.reason_ar || 'تم رفض الصورة لأنها تخالف سياسة المحتوى');
        return;
      }
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleRemovePhoto = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSkip = () => {
    try {
      localStorage.setItem('eva_onboarding_completed', 'true');
    } catch {}
    if (onComplete) onComplete();
  };

  const handlePhotoUploaded = async (file: File) => {
    setIsUploading(true);
    setIsCheckingModeration(true);
    setErrorMsg(null);
    try {
      const modResult = await moderateMediaBeforeUpload(file, 'avatar');
      setIsCheckingModeration(false);
      if (modResult.decision !== 'approve') {
        handleRemovePhoto();
        setErrorMsg(modResult.reason_ar || 'تم رفض الصورة لأنها تخالف سياسة المحتوى');
        return;
      }

      let avatarUrl = '';
      if (supabase && activeUser?.id) {
        try {
          const ext =
            (file.name.split('.').pop() || 'jpg')
              .toLowerCase()
              .replace(/[^a-z0-9]/g, '') || 'jpg';
          const filePath = `${activeUser.id}/${Date.now()}.${ext}`;
          const { error: storageErr } = await supabase.storage
            .from('avatars')
            .upload(filePath, file, {
              upsert: true,
              contentType: file.type || 'image/jpeg',
            });
          if (!storageErr) {
            const { data: pubData } = supabase.storage.from('avatars').getPublicUrl(filePath);
            if (pubData?.publicUrl) {
              avatarUrl = pubData.publicUrl;
            }
          }
        } catch (storageErr) {
          console.warn('Supabase Storage avatar upload fallback:', storageErr);
        }
      }

      if (!avatarUrl) {
        try {
          avatarUrl = await uploadImageToCloudinary(file);
        } catch (cloudErr) {
          console.warn('Cloudinary avatar upload fallback:', cloudErr);
        }
      }

      if (avatarUrl && activeUser?.id && supabase) {
        await upsertProfileWithEmail(supabase, {
          id: String(activeUser.id),
          username: activeUser.username || activeUser.displayName || 'عضو',
          display_name:
            activeUser.name || activeUser.username || activeUser.displayName || 'عضو',
          email: activeUser.email || null,
          avatar_url: avatarUrl,
          bio: activeUser.bio,
        });
        try {
          await supabase
            .from('eva_users')
            .update({ avatar: avatarUrl, avatar_url: avatarUrl })
            .eq('id', String(activeUser.id));
        } catch {}

        await syncAuthSessionMetadata(supabase, {
          full_name: activeUser.full_name || activeUser.name || activeUser.display_name || undefined,
          username: activeUser.username || undefined,
          avatar_url: avatarUrl,
        });

        if (isOfficialEvaEmail(activeUser.email)) {
          dispatchOfficialEvaProfileUpdate({
            id: String(activeUser.id),
            name: activeUser.name || activeUser.username,
            avatar: avatarUrl,
            bio: activeUser.bio,
          });
        }
      }

      if (avatarUrl && activeUser) {
        const updatedUser = {
          ...activeUser,
          avatar: avatarUrl,
          avatar_url: avatarUrl,
          avatarUrl: avatarUrl,
        };
        saveStoredSessionUser(updatedUser);
        if (setCurrentUser) {
          setCurrentUser(updatedUser);
        }
      }

      try {
        localStorage.setItem('eva_onboarding_completed', 'true');
      } catch {}

      if (showToast && avatarUrl) {
        showToast('تم تحديث الصورة الشخصية ✨', '', 'success');
      }

      if (onComplete) onComplete();
    } catch (e: any) {
      console.warn('Avatar upload error:', e);
      try {
        localStorage.setItem('eva_onboarding_completed', 'true');
      } catch {}
      if (onComplete) onComplete();
    } finally {
      setIsUploading(false);
      setIsCheckingModeration(false);
    }
  };

  const handleSubmit = () => {
    if (selectedFile) {
      void handlePhotoUploaded(selectedFile);
    } else {
      handleSkip();
    }
  };

  return (
    <div
      dir="rtl"
      className="min-h-[100dvh] w-full bg-[#000000] text-white flex flex-col justify-between relative overflow-hidden select-none"
    >
      {/* ONE Subtle Ambient Radial Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 -top-12 h-[380px] flex justify-center overflow-hidden"
      >
        <div
          className="w-[420px] h-[420px] rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(168,85,247,0.18) 0%, rgba(236,72,153,0.06) 40%, transparent 70%)',
          }}
        />
      </div>

      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/*"
        className="hidden"
      />

      <div className="h-6" />

      <div className="relative z-10 w-full max-w-[380px] mx-auto px-5 my-auto flex flex-col items-center animate-in fade-in slide-in-from-bottom-2 duration-200">
        {/* Seamless Planet Hero */}
        <div className="flex flex-col items-center text-center mb-4">
          <img
            src={PLANET_LOGO_SRC}
            alt="вιѕнσ"
            draggable={false}
            className="w-28 h-28 object-contain mix-blend-screen animate-planet-float pointer-events-none select-none"
          />
          <h1
            dir="ltr"
            className="mt-1 text-3xl font-bold tracking-[0.18em] bg-gradient-to-r from-white via-purple-100 to-fuchsia-200 bg-clip-text text-transparent leading-tight"
          >
            вιѕнσ
          </h1>
        </div>

        <p className="text-[14px] text-zinc-400 text-center">
          أضف صورتك الشخصية (اختياري)
        </p>

        {errorMsg && (
          <div className="w-full mt-4 p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 flex items-center gap-2.5 text-xs">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Circular Avatar Picker */}
        <div className="my-7 flex flex-col items-center">
          <div className="relative">
            <button
              type="button"
              onClick={triggerFilePicker}
              disabled={isUploading || isCheckingModeration}
              className={`w-28 h-28 rounded-full flex items-center justify-center relative cursor-pointer group transition-all duration-200 overflow-hidden ${
                previewUrl
                  ? 'border-2 border-fuchsia-400/80 ring-4 ring-fuchsia-500/20 shadow-[0_0_28px_-4px_rgba(192,38,211,0.5)]'
                  : 'border-2 border-dashed border-fuchsia-400/40 bg-[#0b0b0f] hover:bg-[#121218] hover:border-fuchsia-400/75'
              }`}
              aria-label="اختيار صورة شخصية"
            >
              {previewUrl ? (
                <>
                  <img
                    src={previewUrl}
                    alt="معاينة الصورة الشخصية"
                    className="w-full h-full object-cover rounded-full"
                  />
                  <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                    <Camera className="w-6 h-6 text-white" />
                  </div>
                </>
              ) : (
                <User className="w-11 h-11 text-zinc-500 group-hover:text-fuchsia-300 transition-colors stroke-[1.5]" />
              )}

              {isCheckingModeration && (
                <div className="absolute inset-0 bg-black/70 flex items-center justify-center rounded-full">
                  <Loader2 className="w-6 h-6 text-fuchsia-400 animate-spin" />
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={triggerFilePicker}
              disabled={isUploading || isCheckingModeration}
              aria-label="إضافة أو تغيير الصورة"
              className="absolute -bottom-1 -left-1 w-9 h-9 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white flex items-center justify-center border-[3px] border-[#000000] shadow-lg shadow-fuchsia-600/35 hover:scale-105 active:scale-95 transition-transform cursor-pointer"
            >
              {previewUrl ? (
                <Camera className="w-4 h-4" />
              ) : (
                <Plus className="w-4 h-4 stroke-[2.6]" />
              )}
            </button>
          </div>

          <div className="mt-3.5 min-h-[28px] flex items-center justify-center">
            {isCheckingModeration ? (
              <span className="text-xs text-fuchsia-300 font-medium flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {MEDIA_MODERATION_CHECKING_LABEL}
              </span>
            ) : previewUrl ? (
              <button
                type="button"
                onClick={handleRemovePhoto}
                className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-rose-400 px-3 py-1.5 rounded-xl hover:bg-white/[0.04] transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>إزالة الصورة</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={triggerFilePicker}
                className="text-xs text-fuchsia-300/90 hover:text-fuchsia-200 font-medium transition-colors cursor-pointer"
              >
                اختر صورة من جهازك
              </button>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="w-full space-y-3">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isUploading || isCheckingModeration}
            className="h-[54px] w-full rounded-2xl font-bold text-[15px] text-white bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] shadow-[0_8px_28px_-6px_rgba(192,38,211,0.55),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-110 active:scale-[0.98] transition-transform duration-150 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
          >
            {isUploading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>
                  {isCheckingModeration ? MEDIA_MODERATION_CHECKING_LABEL : 'جاري إكمال التسجيل...'}
                </span>
              </>
            ) : (
              <span>إكمال التسجيل</span>
            )}
          </button>

          <button
            type="button"
            onClick={handleSkip}
            disabled={isUploading || isCheckingModeration}
            className="h-[52px] w-full rounded-2xl bg-[#0d0d11] hover:bg-[#14141a] border border-white/[0.08] text-zinc-300 hover:text-white font-medium text-[14px] active:scale-[0.98] transition-transform duration-150 cursor-pointer disabled:opacity-50"
          >
            تخطي الآن
          </button>
        </div>
      </div>

      {/* Minimal Footer Signature */}
      <div className="relative z-10 w-full max-w-[380px] mx-auto px-5 pt-3 pb-6 safe-bottom flex items-center justify-center select-none">
        <span dir="ltr" className="text-xs text-zinc-600 font-medium tracking-[0.16em]">
          вιѕнσ
        </span>
      </div>
    </div>
  );
};

export default AvatarSetupScreen;
