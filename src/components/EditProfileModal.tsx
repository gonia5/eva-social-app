import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Loader2,
  AlertCircle,
  User,
} from 'lucide-react';
import { getSupabaseClient, isValidUuid, saveStoredSessionUser } from '../lib/supabase';
import { compressImage } from '../lib/imageCompression';
import {
  moderateMediaBeforeUpload,
  MEDIA_MODERATION_CHECKING_LABEL,
} from '../lib/mediaModeration';
import { InlineModerationAlert } from './InlineModerationAlert';
import {
  uploadAvatarToCloudinary,
  optimizeCloudinaryAvatarUrl,
  ensureCloudinaryUrl,
  stripBase64Url,
} from '../services/cloudinaryService';
import { sanitizeAvatarUrl } from '../lib/normalize';
import { getEnglishUsername } from '../lib/usernameUtils';
import { saveProfileToPublicProfiles, syncAuthSessionMetadata } from '../lib/profileSync';
import { safeResilientUpdate } from '../lib/supabaseResilience';
import { useEva } from '../context/EvaContext';
import {
  upsertProfileWithEmail,
  isOfficialEvaEmail,
  dispatchOfficialEvaProfileUpdate,
} from '../context/EvaProfileContext';

export interface EditProfileModalProps {
  isOpen?: boolean;
  onClose: () => void;
  currentUser?: any;
}

const CLOSE_DURATION_MS = 280;
const AVATARS_BUCKET = 'avatars';

const extractHandleUsername = (user: any): string => {
  const english = getEnglishUsername(user, '');
  if (english && english !== 'user') return english;
  if (user?.handle && typeof user.handle === 'string') {
    const cleaned = user.handle.replace(/^@+/, '').replace(/[^a-zA-Z0-9._]/g, '').toLowerCase();
    if (cleaned.length >= 3) return cleaned;
  }
  if (user?.username && typeof user.username === 'string') {
    const cleaned = user.username.replace(/^@+/, '').replace(/[^a-zA-Z0-9._]/g, '').toLowerCase();
    if (cleaned.length >= 3) return cleaned;
  }
  return '';
};

const extractInitialDisplayName = (user: any): string => {
  return String(
    user?.full_name ||
      user?.fullName ||
      user?.display_name ||
      user?.displayName ||
      user?.name ||
      user?.username ||
      ''
  );
};

export const EditProfileModal: React.FC<EditProfileModalProps> = ({
  isOpen = false,
  onClose,
  currentUser: propUser,
}) => {
  const {
    currentUser: contextUser,
    setCurrentUser,
    setUsers,
    setProfilesMap,
    viewedProfileUser,
    setViewedProfileUser,
    profileCacheRef,
    setReels,
    setPosts,
    supabaseConfig,
    showToast,
  } = useEva();

  // Guard against null user states
  const currentUser = propUser || contextUser || {};

  const initialName = useMemo(() => extractInitialDisplayName(currentUser), [
    currentUser?.full_name,
    currentUser?.fullName,
    currentUser?.display_name,
    currentUser?.displayName,
    currentUser?.name,
    currentUser?.username,
  ]);
  const initialUsername = useMemo(() => extractHandleUsername(currentUser), [
    currentUser?.handle,
    currentUser?.username,
    currentUser?.email,
  ]);
  const initialBio = useMemo(() => String(currentUser?.bio || ''), [currentUser?.bio]);
  const initialAvatar = useMemo(
    () =>
      sanitizeAvatarUrl(
        stripBase64Url(
          currentUser?.avatar_url ||
            currentUser?.avatar ||
            currentUser?.photoURL ||
            currentUser?.avatarUrl ||
            ''
        )
      ) || '',
    [currentUser?.avatar_url, currentUser?.avatar, currentUser?.photoURL, currentUser?.avatarUrl]
  );

  const [name, setName] = useState<string>(initialName);
  const [username, setUsername] = useState<string>(initialUsername);
  const [bio, setBio] = useState<string>(initialBio);
  const [avatarUrl, setAvatarUrl] = useState<string>(initialAvatar);

  const [previewAvatar, setPreviewAvatar] = useState<string | null>(null);
  const [selectedAvatarFile, setSelectedAvatarFile] = useState<File | null>(null);
  const [hasAvatarChange, setHasAvatarChange] = useState<boolean>(false);
  const [isUploadingImage, setIsUploadingImage] = useState<boolean>(false);
  const [isModeratingAvatar, setIsModeratingAvatar] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [moderationError, setModerationError] = useState<string | null>(null);

  // Smooth open/close animation state machine (keeps portal mounted 280ms during close)
  const [isVisible, setIsVisible] = useState<boolean>(isOpen);
  const [isClosing, setIsClosing] = useState<boolean>(false);
  const [isEntered, setIsEntered] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const wasOpenRef = useRef<boolean>(false);
  const moderatedFileRef = useRef<File | null>(null);

  // Manage smooth open & parent-driven close animations
  useEffect(() => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (isOpen) {
      setIsVisible(true);
      setIsClosing(false);
      let raf2: number | null = null;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setIsEntered(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2 !== null) window.cancelAnimationFrame(raf2);
      };
    }

    if (isVisible) {
      setIsClosing(true);
      setIsEntered(false);
      closeTimerRef.current = window.setTimeout(() => {
        setIsVisible(false);
        setIsClosing(false);
      }, CLOSE_DURATION_MS);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  // Hydrate inputs ONLY on false -> true open transition so background user updates NEVER wipe selectedAvatarFile
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setName(initialName);
      setUsername(initialUsername);
      setBio(initialBio);
      setAvatarUrl(initialAvatar);
      setPreviewAvatar(null);
      setSelectedAvatarFile(null);
      setHasAvatarChange(false);
      moderatedFileRef.current = null;
      setError(null);
      setModerationError(null);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialName, initialUsername, initialBio, initialAvatar]);

  // Clean up object URL preview on unmount or change
  useEffect(() => {
    return () => {
      if (previewAvatar && previewAvatar.startsWith('blob:')) {
        URL.revokeObjectURL(previewAvatar);
      }
    };
  }, [previewAvatar]);

  const handleRequestClose = useCallback(() => {
    if (isSaving || isClosing) return;
    setIsClosing(true);
    setIsEntered(false);
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      setIsVisible(false);
      setIsClosing(false);
      onClose();
    }, CLOSE_DURATION_MS);
  }, [isSaving, isClosing, onClose]);

  // Escape key dismissal
  useEffect(() => {
    if (!isVisible) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleRequestClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVisible, handleRequestClose]);

  const hasChanges = useMemo(() => {
    return (
      hasAvatarChange ||
      selectedAvatarFile !== null ||
      name.trim() !== initialName.trim() ||
      username.trim().toLowerCase() !== initialUsername.trim().toLowerCase() ||
      bio.trim() !== initialBio.trim()
    );
  }, [hasAvatarChange, selectedAvatarFile, name, username, bio, initialName, initialUsername, initialBio]);

  // Gallery image selection with unified AI visual moderation (rejects both reject & review for avatars)
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same image always triggers onChange
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('يرجى اختيار ملف صورة صالح');
      showToast('يرجى اختيار ملف صورة صالح', undefined, 'warning');
      return;
    }

    setError(null);
    setModerationError(null);
    setIsModeratingAvatar(true);
    const modResult = await moderateMediaBeforeUpload(file, 'avatar');
    setIsModeratingAvatar(false);

    if (modResult.decision !== 'approve') {
      setSelectedAvatarFile(null);
      setHasAvatarChange(false);
      moderatedFileRef.current = null;
      setPreviewAvatar(null);
      setModerationError(modResult.reason_ar || 'تم رفض الصورة لأنها تخالف سياسة المحتوى');
      return;
    }

    moderatedFileRef.current = file;
    setSelectedAvatarFile(file);
    const localPreviewUrl = URL.createObjectURL(file);
    setPreviewAvatar(localPreviewUrl);
    setHasAvatarChange(true);
    setError(null);
    setModerationError(null);
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSaving || isModeratingAvatar || !hasChanges) return;

    const rawTypedUsername = username
      .trim()
      .replace(/^@+/, '')
      .replace(/[^a-zA-Z0-9._]/g, '')
      .toLowerCase();

    const usernameChanged = rawTypedUsername !== initialUsername.trim().toLowerCase();
    const sanitizedUsername = rawTypedUsername || initialUsername || getEnglishUsername(currentUser, 'user');

    if (usernameChanged && (sanitizedUsername.length < 3 || !/^[a-zA-Z0-9._]+$/.test(sanitizedUsername))) {
      setError('يجب أن يتكون اسم المستخدم من 3 أحرف إنجليزية أو أرقام على الأقل (يُسمح بـ _ و . فقط)');
      return;
    }

    if (!sanitizedUsername || sanitizedUsername.length < 2) {
      setError('يجب أن يتكون اسم المستخدم من 3 أحرف إنجليزية أو أرقام على الأقل (يُسمح بـ _ و . فقط)');
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const uid = currentUser?.id || contextUser?.id || currentUser?.uid;
      if (!uid) {
        throw new Error('لم يتم العثور على معرّف المستخدم');
      }

      const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      const cleanName = name.trim() || sanitizedUsername;
      const cleanHandle = `@${sanitizedUsername.toLowerCase()}`;
      const cleanBio = bio.trim();

      // 1. Check username/handle uniqueness in eva_users if changed
      const previousHandle = initialUsername.toLowerCase();
      if (supabase && sanitizedUsername.toLowerCase() !== previousHandle) {
        const { data: existingUsers, error: checkErr } = await supabase
          .from('eva_users')
          .select('id, username, handle')
          .or(`handle.ilike.${cleanHandle},username.ilike.${sanitizedUsername}`)
          .neq('id', String(uid))
          .limit(1);

        if (!checkErr && existingUsers && existingUsers.length > 0) {
          throw new Error('اسم المستخدم هذا مستخدم بالفعل، يرجى اختيار اسم آخر');
        }
      }

      // 2. Reliable Avatar Upload to Supabase Storage 'avatars' bucket (with clear error reporting)
      let finalAvatarUrl = sanitizeAvatarUrl(stripBase64Url(avatarUrl)) || '';

      if (selectedAvatarFile) {
        // Ensure unified visual moderation check passed for this exact file
        if (moderatedFileRef.current !== selectedAvatarFile) {
          setIsModeratingAvatar(true);
          const modResult = await moderateMediaBeforeUpload(selectedAvatarFile, 'avatar');
          setIsModeratingAvatar(false);
          if (modResult.decision !== 'approve') {
            setSelectedAvatarFile(null);
            setHasAvatarChange(false);
            moderatedFileRef.current = null;
            setPreviewAvatar(null);
            setModerationError(modResult.reason_ar || 'تم رفض الصورة لأنها تخالف سياسة المحتوى');
            setIsSaving(false);
            return;
          }
          moderatedFileRef.current = selectedAvatarFile;
        }

        setIsUploadingImage(true);
        try {
          let fileToUpload: File = selectedAvatarFile;
          try {
            fileToUpload = await compressImage(selectedAvatarFile);
          } catch (compressErr) {
            console.warn('Avatar compression skipped, using original file:', compressErr);
            fileToUpload = selectedAvatarFile;
          }

          const rawExt = (fileToUpload.name?.split('.').pop() || selectedAvatarFile.name?.split('.').pop() || 'jpg')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '');
          const ext = rawExt || 'jpg';
          const filePath = `${String(uid)}/avatar-${Date.now()}.${ext}`;
          const contentType = fileToUpload.type || selectedAvatarFile.type || 'image/jpeg';

          let uploadedStorageUrl = '';
          let storageErrorMessage = '';

          if (supabase) {
            const { data: storageData, error: storageErr } = await supabase.storage
              .from(AVATARS_BUCKET)
              .upload(filePath, fileToUpload, {
                cacheControl: '3600',
                contentType,
                upsert: true,
              });

            if (storageErr) {
              console.error('Supabase Storage avatars upload error:', storageErr);
              storageErrorMessage = storageErr.message || 'فشل رفع الصورة إلى مساحة التخزين';
            } else if (storageData) {
              const { data: pubUrlData } = supabase.storage
                .from(AVATARS_BUCKET)
                .getPublicUrl(storageData.path || filePath);
              if (pubUrlData?.publicUrl) {
                uploadedStorageUrl = pubUrlData.publicUrl;
              } else {
                storageErrorMessage = 'تعذر الحصول على الرابط العام للصورة';
              }
            }
          }

          if (uploadedStorageUrl) {
            finalAvatarUrl = uploadedStorageUrl;
          } else {
            // Try Cloudinary fallback if Supabase Storage bucket policy rejects the upload
            try {
              const cloudUrl = await uploadAvatarToCloudinary(fileToUpload);
              if (cloudUrl) {
                finalAvatarUrl = cloudUrl;
              } else {
                throw new Error(storageErrorMessage || 'فشل رفع الصورة الشخصية');
              }
            } catch (cloudErr: any) {
              throw new Error(
                storageErrorMessage
                  ? `فشل رفع الصورة: ${storageErrorMessage}`
                  : cloudErr?.message || 'فشل رفع الصورة الشخصية إلى السحابة'
              );
            }
          }

          if (!finalAvatarUrl) {
            throw new Error(storageErrorMessage || 'لم يتم إرجاع رابط الصورة الشخصية');
          }

          setAvatarUrl(finalAvatarUrl);
        } finally {
          setIsUploadingImage(false);
        }
      } else if (avatarUrl && (avatarUrl.startsWith('data:') || avatarUrl.startsWith('blob:'))) {
        setIsUploadingImage(true);
        try {
          const uploaded = await ensureCloudinaryUrl(avatarUrl, 'image');
          finalAvatarUrl = optimizeCloudinaryAvatarUrl(uploaded);
          setAvatarUrl(finalAvatarUrl);
        } catch (uploadErr: any) {
          console.error('Cloudinary fallback upload error:', uploadErr);
          finalAvatarUrl = '';
        } finally {
          setIsUploadingImage(false);
        }
      }

      // Strictly block any data:, blob:, or mock URL from ever reaching the database
      finalAvatarUrl = sanitizeAvatarUrl(stripBase64Url(finalAvatarUrl)) || '';
      if (selectedAvatarFile && !finalAvatarUrl) {
        throw new Error('تعذر حفظ رابط الصورة الشخصية، يرجى المحاولة مرة أخرى');
      }

      // 3. Save Profile Data (avatar_url, full_name, username, bio) to public.profiles & eva_users in Supabase
      if (supabase) {
        // 3a. Save to `public.profiles` (Single Source of Truth)
        const profileSaveRes = await saveProfileToPublicProfiles(supabase, {
          id: String(uid),
          username: sanitizedUsername,
          full_name: cleanName,
          bio: cleanBio,
          avatar_url: finalAvatarUrl || null,
          email: currentUser?.email || null,
        });

        if (!profileSaveRes.ok) {
          await upsertProfileWithEmail(supabase, {
            id: String(uid),
            username: sanitizedUsername,
            full_name: cleanName,
            display_name: cleanName,
            email: currentUser?.email || null,
            avatar_url: finalAvatarUrl || null,
            bio: cleanBio,
          });
        }

        // 3a-ii. Wipe old Google user_metadata from Supabase Auth session permanently
        await syncAuthSessionMetadata(supabase, {
          full_name: cleanName,
          username: sanitizedUsername,
          avatar_url: finalAvatarUrl || null,
        });

        const corePayload: Record<string, any> = {
          username: sanitizedUsername,
          handle: cleanHandle,
          bio: cleanBio,
          avatar: finalAvatarUrl || null,
        };

        // 3b. Save to `eva_users` table (try extended columns first, then fallback cleanly)
        let { data: updatedRows, error: updateErr } = await supabase
          .from('eva_users')
          .update({
            ...corePayload,
            name: cleanName,
            avatar_url: finalAvatarUrl || null,
          })
          .eq('id', String(uid))
          .select('id');

        if (updateErr) {
          const retryRes = await supabase
            .from('eva_users')
            .update(corePayload)
            .eq('id', String(uid))
            .select('id');
          updatedRows = retryRes.data;
          updateErr = retryRes.error;
        }

        if (updateErr) {
          const minimalRes = await supabase
            .from('eva_users')
            .update({
              username: sanitizedUsername,
              bio: cleanBio,
              avatar: finalAvatarUrl || null,
            })
            .eq('id', String(uid))
            .select('id');
          updatedRows = minimalRes.data;
          updateErr = minimalRes.error;
        }

        if (updateErr) {
          console.error('Supabase eva_users update error:', updateErr);
          throw new Error(updateErr.message || 'فشل تحديث الملف الشخصي في قاعدة البيانات');
        }

        // If user row did not exist yet in eva_users, upsert it
        if (!updatedRows || updatedRows.length === 0) {
          const { error: upsertErr } = await supabase.from('eva_users').upsert({
            id: String(uid),
            username: sanitizedUsername,
            handle: cleanHandle,
            email: currentUser?.email || `${sanitizedUsername.toLowerCase()}@eva.local`,
            bio: cleanBio,
            avatar: finalAvatarUrl || null,
            created_at: currentUser?.createdAt || new Date().toISOString(),
          });
          if (upsertErr) {
            console.warn('eva_users upsert fallback note:', upsertErr);
          }
        }

        if (isOfficialEvaEmail(currentUser?.email)) {
          dispatchOfficialEvaProfileUpdate({
            id: String(uid),
            name: cleanName,
            username: sanitizedUsername,
            avatar: finalAvatarUrl || null,
            bio: cleanBio,
          });
        }

        // 4. Sync Across Reels, Comments, Posts & Notifications in background (No Stale Data)
        void (async () => {
          try {
            const bgTasks: Promise<any>[] = [
              safeResilientUpdate(
                supabase,
                'eva_reels',
                {
                  user_name: cleanName,
                  user_avatar: finalAvatarUrl || '',
                },
                'user_id',
                String(uid)
              ),
              safeResilientUpdate(
                supabase,
                'eva_comments',
                {
                  username: cleanName,
                  user_avatar: finalAvatarUrl || '',
                },
                'user_id',
                String(uid)
              ),
              safeResilientUpdate(
                supabase,
                'eva_posts',
                {
                  author_name: cleanName,
                  author_avatar: finalAvatarUrl || '',
                },
                'author_id',
                String(uid)
              ),
            ];

            if (isValidUuid(String(uid))) {
              bgTasks.push(
                safeResilientUpdate(
                  supabase,
                  'eva_notifications',
                  {
                    actor_name: cleanName,
                    actor_avatar: finalAvatarUrl || '',
                  },
                  'actor_id',
                  String(uid)
                )
              );
            }

            await Promise.allSettled(bgTasks);
          } catch (syncErr) {
            console.warn('Background denormalized sync note:', syncErr);
          }
        })();
      }

      // 5. Immediately update global/profile user state so the new avatar appears instantly without refresh
      const updatedUserPayload = {
        ...currentUser,
        id: String(uid),
        name: cleanName,
        full_name: cleanName,
        displayName: cleanName,
        display_name: cleanName,
        username: sanitizedUsername,
        handle: cleanHandle,
        bio: cleanBio,
        avatar: finalAvatarUrl || undefined,
        avatar_url: finalAvatarUrl || undefined,
        photoURL: finalAvatarUrl || undefined,
      };

      if (setCurrentUser) {
        setCurrentUser(updatedUserPayload);
      }

      if (setUsers) {
        setUsers((prev) => {
          const exists = prev.some((u) => String(u.id) === String(uid));
          if (!exists) return [updatedUserPayload, ...prev];
          return prev.map((u) => (String(u.id) === String(uid) ? { ...u, ...updatedUserPayload } : u));
        });
      }

      if (setProfilesMap) {
        setProfilesMap((prev) => ({
          ...prev,
          [String(uid)]: {
            ...(prev[String(uid)] || {}),
            ...updatedUserPayload,
          },
          [String(uid).toLowerCase()]: {
            ...(prev[String(uid).toLowerCase()] || {}),
            ...updatedUserPayload,
          },
        }));
      }

      if (setViewedProfileUser && viewedProfileUser && String(viewedProfileUser.id) === String(uid)) {
        setViewedProfileUser({ ...viewedProfileUser, ...updatedUserPayload });
      }

      if (profileCacheRef?.current) {
        const lowerUid = String(uid).toLowerCase();
        const existingCache = profileCacheRef.current[String(uid)] || profileCacheRef.current[lowerUid] || {};
        const nextCache = {
          ...existingCache,
          user: { ...(existingCache.user || {}), ...updatedUserPayload },
        };
        profileCacheRef.current[String(uid)] = nextCache;
        profileCacheRef.current[lowerUid] = nextCache;
        try {
          sessionStorage.setItem('eva_session_profile_cache', JSON.stringify(profileCacheRef.current));
        } catch {}
      }

      if (setReels) {
        setReels((prev) =>
          prev.map((r: any) => {
            const isMine =
              String(r.authorId || r.user_id || r.author_id || r.author?.id) === String(uid);
            if (!isMine) return r;
            return {
              ...r,
              username: cleanName,
              user_name: cleanName,
              user_avatar: finalAvatarUrl || r.user_avatar,
              author: r.author
                ? {
                    ...r.author,
                    name: cleanName,
                    full_name: cleanName,
                    username: sanitizedUsername,
                    handle: cleanHandle,
                    avatar: finalAvatarUrl || r.author.avatar,
                    avatar_url: finalAvatarUrl || r.author.avatar_url,
                  }
                : updatedUserPayload,
            };
          })
        );
      }

      if (setPosts) {
        setPosts((prev) =>
          prev.map((p: any) => {
            const isMine =
              String(p.authorId || p.user_id || p.author_id || p.author?.id) === String(uid);
            if (!isMine) return p;
            return {
              ...p,
              username: cleanName,
              user_avatar: finalAvatarUrl || p.user_avatar,
              author: p.author
                ? {
                    ...p.author,
                    name: cleanName,
                    full_name: cleanName,
                    username: sanitizedUsername,
                    handle: cleanHandle,
                    avatar: finalAvatarUrl || p.author.avatar,
                    avatar_url: finalAvatarUrl || p.author.avatar_url,
                  }
                : updatedUserPayload,
            };
          })
        );
      }

      // Persist updated session user in localStorage
      try {
        saveStoredSessionUser(updatedUserPayload);
        localStorage.setItem('eva_persistent_user_session', JSON.stringify(updatedUserPayload));
        localStorage.setItem('eva_session_user', JSON.stringify(updatedUserPayload));
        localStorage.setItem('eva_user', JSON.stringify(updatedUserPayload));
      } catch {}

      showToast('تم تحديث الملف الشخصي بنجاح ✨', undefined, 'success');

      // Reset file selection & close smoothly
      setSelectedAvatarFile(null);
      setHasAvatarChange(false);
      moderatedFileRef.current = null;
      setIsSaving(false);
      setIsUploadingImage(false);
      setIsModeratingAvatar(false);
      setIsClosing(true);
      setIsEntered(false);
      closeTimerRef.current = window.setTimeout(() => {
        setIsVisible(false);
        setIsClosing(false);
        onClose();
      }, CLOSE_DURATION_MS);
    } catch (err: any) {
      console.error('Error saving profile:', err);
      const errMsg = err?.message || 'حدث خطأ أثناء حفظ التعديلات، يرجى المحاولة مرة أخرى';
      setError(errMsg);
      showToast('خطأ في الحفظ', errMsg, 'error');
      setIsSaving(false);
      setIsUploadingImage(false);
      setIsModeratingAvatar(false);
    }
  };

  if (!isVisible || typeof document === 'undefined') return null;

  const currentDisplayAvatar = previewAvatar || avatarUrl || currentUser?.avatar_url || currentUser?.avatar || currentUser?.photoURL;
  const isAvatarBusy = isModeratingAvatar || isUploadingImage;
  const canSave = hasChanges && !isSaving && !isAvatarBusy;

  const bioCountColor =
    bio.length >= 150
      ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/20'
      : bio.length >= 135
      ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20'
      : 'text-zinc-500 dark:text-zinc-400 bg-[#F4F4F8] dark:bg-white/[0.04] border-zinc-200 dark:border-white/[0.07]';

  return createPortal(
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="تعديل الملف الشخصي"
      style={{
        transition: isClosing
          ? 'transform 240ms ease-in, opacity 220ms ease-in'
          : 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out',
      }}
      className={`fixed inset-0 z-[9999] bg-white dark:bg-[#000000] text-[#09090B] dark:text-white flex flex-col select-none font-sans will-change-[transform,opacity] ${
        isEntered && !isClosing
          ? 'translate-y-0 opacity-100'
          : 'translate-y-full opacity-0'
      }`}
    >
      {/* 1. Minimalist Sticky Top Header */}
      <header className="sticky top-0 z-10 h-14 px-4 bg-white/90 dark:bg-black/80 backdrop-blur-xl border-b border-zinc-200/80 dark:border-white/[0.06] flex items-center justify-between shrink-0 pt-[env(safe-area-inset-top,0px)]">
        {/* Right: Cancel */}
        <button
          type="button"
          onClick={handleRequestClose}
          disabled={isSaving}
          className="text-[15px] text-zinc-500 dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white active:scale-95 transition-all disabled:opacity-40 cursor-pointer py-1 px-1"
        >
          إلغاء
        </button>

        {/* Center: Title */}
        <h2 className="text-[16px] font-semibold text-[#09090B] dark:text-white tracking-tight">
          تعديل الملف الشخصي
        </h2>

        {/* Left: Smart Save Pill */}
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={!canSave}
          className={`h-9 px-4 rounded-full text-[14px] font-semibold transition-all active:scale-95 flex items-center justify-center gap-1.5 ${
            isSaving
              ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white opacity-90 cursor-wait'
              : canSave
              ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-[0_0_20px_rgba(192,38,211,0.35)] hover:opacity-95 cursor-pointer'
              : 'bg-zinc-200/80 dark:bg-white/[0.07] text-zinc-400 dark:text-zinc-500 cursor-not-allowed'
          }`}
        >
          {isSaving ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span className="text-[13px]">جاري الحفظ...</span>
            </>
          ) : (
            <span>حفظ</span>
          )}
        </button>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain">
        <form
          onSubmit={handleSave}
          className="px-5 pb-[max(3rem,env(safe-area-inset-bottom,0px))] max-w-md mx-auto"
        >
          {/* 2. Hero Avatar Studio Section */}
          <div className="py-7 flex flex-col items-center relative">
            {/* Soft Radial Ambient Violet/Fuchsia Glow */}
            <div
              aria-hidden="true"
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-36 h-36 bg-fuchsia-500/12 dark:bg-fuchsia-600/15 blur-3xl rounded-full pointer-events-none"
            />

            {/* Strictly Gallery-Only Input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
            />

            <button
              type="button"
              onClick={() => !isAvatarBusy && !isSaving && fileInputRef.current?.click()}
              disabled={isAvatarBusy || isSaving}
              className="relative group cursor-pointer active:scale-95 transition-transform focus:outline-none"
              aria-label="تغيير صورة الحساب"
            >
              {/* Luminous Gradient Ring */}
              <div className="w-24 h-24 rounded-full p-[2.5px] bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] shadow-[0_0_28px_rgba(192,38,211,0.32)]">
                {/* Crisp Inner Ring */}
                <div className="w-full h-full rounded-full bg-white dark:bg-black p-[2px] overflow-hidden relative">
                  <div className="w-full h-full rounded-full bg-[#F4F4F8] dark:bg-[#111118] overflow-hidden flex items-center justify-center">
                    {currentDisplayAvatar ? (
                      <img
                        src={currentDisplayAvatar}
                        alt={name || username}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <User className="w-10 h-10 text-zinc-400 dark:text-zinc-500" />
                    )}
                  </div>

                  {/* Frosted Dark Spinner Overlay during NSFW check or Upload */}
                  {isAvatarBusy && (
                    <div className="absolute inset-0 rounded-full bg-black/60 dark:bg-black/70 backdrop-blur-sm flex items-center justify-center">
                      <Loader2 className="w-6 h-6 text-fuchsia-400 animate-spin" />
                    </div>
                  )}
                </div>
              </div>

              {/* Sleek Floating Camera Badge */}
              <span className="absolute bottom-0 left-0 w-8 h-8 rounded-full bg-white dark:bg-[#15151d] border border-zinc-200 dark:border-white/15 flex items-center justify-center text-purple-600 dark:text-fuchsia-400 shadow-lg group-hover:scale-105 transition-transform">
                <Camera className="w-4 h-4" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => !isAvatarBusy && !isSaving && fileInputRef.current?.click()}
              disabled={isAvatarBusy || isSaving}
              className="mt-3 text-[13.5px] font-medium text-purple-600 dark:text-fuchsia-400 hover:text-purple-500 dark:hover:text-fuchsia-300 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
            >
              {isModeratingAvatar
                ? MEDIA_MODERATION_CHECKING_LABEL
                : isUploadingImage
                ? 'جاري رفع الصورة...'
                : 'تغيير صورة الحساب'}
            </button>
          </div>

          {moderationError && (
            <InlineModerationAlert
              reason={moderationError}
              onDismiss={() => setModerationError(null)}
              className="mb-5"
            />
          )}

          {/* Inline Soft-Red Alert Pill */}
          {error && (
            <div className="mb-5 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 px-4 py-3 text-[13px] text-red-600 dark:text-red-400 flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
              <span className="leading-snug">{error}</span>
            </div>
          )}

          {/* 3. Ultra-Clean Form Fields */}
          <div className="space-y-5">
            {/* Field 1: الاسم الكامل */}
            <div>
              <label
                htmlFor="edit-profile-fullname"
                className="text-[13px] font-medium text-zinc-600 dark:text-zinc-400 mb-2 block"
              >
                الاسم الكامل
              </label>
              <input
                id="edit-profile-fullname"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="اسمك الظاهر في الملف الشخصي"
                className="w-full h-[52px] px-4 rounded-2xl bg-[#F4F4F8] dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.08] text-[15px] text-[#09090B] dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600 focus:border-fuchsia-500/60 focus:bg-white dark:focus:bg-white/[0.06] focus:outline-none transition-all"
              />
            </div>

            {/* Field 2: اسم المستخدم */}
            <div>
              <label
                htmlFor="edit-profile-username"
                className="text-[13px] font-medium text-zinc-600 dark:text-zinc-400 mb-2 block"
              >
                اسم المستخدم
              </label>
              <div
                dir="ltr"
                className="h-[52px] px-4 rounded-2xl bg-[#F4F4F8] dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.08] flex items-center gap-1.5 focus-within:border-fuchsia-500/60 focus-within:bg-white dark:focus-within:bg-white/[0.06] transition-all"
              >
                <span className="text-zinc-500 font-medium text-[15px] select-none">@</span>
                <input
                  id="edit-profile-username"
                  type="text"
                  value={username}
                  onChange={(e) => {
                    const clean = e.target.value.replace(/[^a-zA-Z0-9._]/g, '').toLowerCase();
                    setUsername(clean);
                    if (error) setError(null);
                  }}
                  placeholder="username"
                  dir="ltr"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="flex-1 bg-transparent text-[15px] text-[#09090B] dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600 focus:outline-none font-sans"
                />
              </div>
              <p className="mt-2 text-[11.5px] text-zinc-500 text-right">
                الأحرف الإنجليزية والأرقام والشرطة السفلية (_) والنقطة (.) فقط
              </p>
            </div>

            {/* Field 3: النبذة التعريفية */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label
                  htmlFor="edit-profile-bio"
                  className="text-[13px] font-medium text-zinc-600 dark:text-zinc-400"
                >
                  النبذة التعريفية
                </label>
                <span
                  dir="ltr"
                  className={`text-[11px] font-medium tabular-nums px-2 py-0.5 rounded-full border transition-colors ${bioCountColor}`}
                >
                  {bio.length} / 150
                </span>
              </div>
              <textarea
                id="edit-profile-bio"
                value={bio}
                onChange={(e) => {
                  setBio(e.target.value.slice(0, 150));
                  if (error) setError(null);
                }}
                placeholder="اكتب نبذة مختصرة عنك في مجتمع вιѕнσ..."
                maxLength={150}
                rows={4}
                className="w-full min-h-[110px] p-4 rounded-2xl bg-[#F4F4F8] dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.08] text-[15px] text-[#09090B] dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600 leading-relaxed resize-none focus:border-fuchsia-500/60 focus:bg-white dark:focus:bg-white/[0.06] focus:outline-none transition-all"
              />
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default EditProfileModal;
