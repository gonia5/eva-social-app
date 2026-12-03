// src/services/cloudinaryService.ts
import { compressImage } from '../lib/imageCompression';

/**
 * Cloudinary Configuration
 * Using verified unsigned credentials for direct client-side uploads.
 */
export const CLOUD_NAME = 'vpnyjb3i';
export const UPLOAD_PRESET = 'eva.storb';

/**
 * 1. Smart Bandwidth Compression for Cloudinary Video URLs
 * Injects f_auto,q_auto into the Cloudinary upload path (/upload/ -> /upload/f_auto,q_auto/)
 * so Cloudinary dynamically delivers the most highly compressed format (WebM, AV1, or optimized MP4)
 * supported by the user's specific browser.
 */
export const optimizeCloudinaryVideoUrl = (url?: string): string => {
  if (!url || typeof url !== 'string') return '';
  if (!url.includes('cloudinary.com')) return url;

  // Ensure HTTPS is strictly used
  let safeUrl = url.replace(/^http:\/\//i, 'https://');

  // Inject f_auto,q_auto into the URL path if not already present
  if (!safeUrl.includes('/f_auto,q_auto/')) {
    safeUrl = safeUrl.replace(/\/upload\//, '/upload/f_auto,q_auto/');
  }

  return safeUrl;
};

/**
 * 2. Generate Video Poster (Thumbnail)
 * Replaces video extensions (.mp4, .mov, .webm, .mkv, etc.) with .jpg and grabs frame at 0 seconds.
 */
export const generateCloudinaryVideoPoster = (url?: string): string => {
  if (!url || typeof url !== 'string') return '';
  if (!url.includes('cloudinary.com')) return '';

  // Replace video extensions with .jpg
  let posterUrl = url.replace(/\.(mp4|mov|webm|mkv|m4v)(\?.*)?$/i, '.jpg$2');
  if (posterUrl === url && !posterUrl.endsWith('.jpg')) {
    posterUrl = posterUrl.replace(/\.[^/.]+$/, '.jpg');
  }

  posterUrl = posterUrl.replace(/^http:\/\//i, 'https://');
  if (!posterUrl.includes('/so_0/')) {
    posterUrl = posterUrl.replace(/\/upload\//, '/upload/f_auto,q_auto,so_0/');
  }

  return posterUrl;
};

/**
 * 3. Upload Video Directly to Cloudinary
 * Uses unsigned upload preset so videos can be uploaded directly from the client (React).
 */
export const uploadVideoToCloudinary = async (file: File | Blob): Promise<string> => {
  if (!CLOUD_NAME || (CLOUD_NAME as string) === 'your_cloud_name_here') {
    throw new Error('Cloudinary CLOUD_NAME is not configured.');
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', UPLOAD_PRESET);
  formData.append('resource_type', 'video'); // Explicitly define as video

  try {
    const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/video/upload`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      const errorMsg = errData?.error?.message || `Upload failed with status: ${response.status} (${response.statusText})`;
      console.error('Cloudinary API upload error:', errData);
      throw new Error(`Cloudinary: ${errorMsg}`);
    }

    const data = await response.json();
    const videoUrl = data.secure_url || data.url || '';
    if (!videoUrl) {
      throw new Error('Cloudinary response did not contain a valid video URL');
    }
    return videoUrl;
  } catch (error) {
    console.error('Error uploading to Cloudinary:', error);
    throw error;
  }
};

// Fast client-side image compressor (WebWorker + WebP/JPEG visually lossless <= 0.5MB)
export const compressImageBeforeUpload = async (file: File): Promise<File | Blob> => {
  return await compressImage(file);
};

export const uploadToCloudinary = async (
  file: File | Blob,
  resourceType: 'image' | 'video' = 'image'
): Promise<string> => {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', UPLOAD_PRESET);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/${resourceType}/upload`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const errorDetails = await response.json().catch(() => ({}));
    throw new Error(errorDetails.error?.message || 'فشل رفع الملف إلى Cloudinary');
  }

  const data = await response.json();
  return data.secure_url;
};

export const uploadImageToCloudinary = async (file: File): Promise<string> => {
  try {
    const compressed = await compressImageBeforeUpload(file);
    return await uploadToCloudinary(compressed as File, 'image');
  } catch (e) {
    return await uploadToCloudinary(file, 'image');
  }
};

/**
 * Client-side avatar compressor: uses visually lossless WebP/JPEG compression via WebWorker
 */
export const compressAvatarBeforeUpload = async (file: File): Promise<File | Blob> => {
  return await compressImage(file);
};

/**
 * Formats a Cloudinary avatar URL with automatic optimization parameters:
 * f_auto,q_auto,w_300,h_300,c_fill
 */
export const optimizeCloudinaryAvatarUrl = (url?: string): string => {
  if (!url || typeof url !== 'string') return '';
  if (!url.includes('res.cloudinary.com') || !url.includes('/upload/')) return url;

  const httpsUrl = url.replace(/^http:\/\//i, 'https://');
  // Remove any existing transformation segment if we are formatting a fresh upload URL
  if (httpsUrl.includes('/upload/f_auto,q_auto,w_300,h_300,c_fill/')) {
    return httpsUrl;
  }
  return httpsUrl.replace(/\/upload\/(?:f_auto,q_auto\/)?/, '/upload/f_auto,q_auto,w_300,h_300,c_fill/');
};

/**
 * Compresses avatar to max 400x400 (quality 0.8), uploads to Cloudinary /image/upload
 * using the same preset as reels, and formats with f_auto,q_auto,w_300,h_300,c_fill.
 */
export const uploadAvatarToCloudinary = async (file: File): Promise<string> => {
  const compressed = await compressAvatarBeforeUpload(file);
  const rawUrl = await uploadToCloudinary(compressed, 'image');
  return optimizeCloudinaryAvatarUrl(rawUrl);
};

/**
 * Strips any raw Base64 (data:) or blob: URLs so they can NEVER be written to Supabase.
 */
export const stripBase64Url = (url?: string | null): string => {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return '';
  }
  return trimmed;
};

/**
 * Ensures any File, Blob, or Base64 (data:image/..., data:audio/..., data:video/...)
 * is uploaded to Cloudinary first and returns only a short https://res.cloudinary.com/... URL.
 * Never returns a data: or blob: string.
 */
export const ensureCloudinaryUrl = async (
  input?: File | Blob | string | null,
  resourceType: 'image' | 'video' = 'image'
): Promise<string> => {
  if (!input) return '';

  if (input instanceof File) {
    if (input.type.startsWith('video/') || input.type.startsWith('audio/') || resourceType === 'video') {
      return await uploadVideoToCloudinary(input);
    }
    return await uploadImageToCloudinary(input);
  }

  if (input instanceof Blob) {
    if (resourceType === 'image' && input.type.startsWith('image/')) {
      const asFile = new File([input], 'image.jpg', {
        type: input.type || 'image/jpeg',
        lastModified: Date.now(),
      });
      return await uploadImageToCloudinary(asFile);
    }
    return await uploadToCloudinary(input, resourceType);
  }

  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return '';

    if (trimmed.startsWith('https://res.cloudinary.com/')) {
      return trimmed;
    }

    if (trimmed.startsWith('data:')) {
      const isVideoOrAudio =
        trimmed.startsWith('data:video/') ||
        trimmed.startsWith('data:audio/') ||
        resourceType === 'video';
      const uploadType = isVideoOrAudio ? 'video' : 'image';

      const formData = new FormData();
      formData.append('file', trimmed);
      formData.append('upload_preset', UPLOAD_PRESET);

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/${uploadType}/upload`,
        {
          method: 'POST',
          body: formData,
        }
      );

      if (!response.ok) {
        const errorDetails = await response.json().catch(() => ({}));
        throw new Error(errorDetails.error?.message || 'فشل رفع الوسائط إلى Cloudinary');
      }

      const data = await response.json();
      return data.secure_url || '';
    }

    if (trimmed.startsWith('blob:')) {
      try {
        const res = await fetch(trimmed);
        const blob = await res.blob();
        const isVideoOrAudio =
          blob.type.startsWith('video/') ||
          blob.type.startsWith('audio/') ||
          resourceType === 'video';
        if (!isVideoOrAudio && blob.type.startsWith('image/')) {
          const asFile = new File([blob], 'image.jpg', {
            type: blob.type || 'image/jpeg',
            lastModified: Date.now(),
          });
          return await uploadImageToCloudinary(asFile);
        }
        return await uploadToCloudinary(blob, isVideoOrAudio ? 'video' : 'image');
      } catch (err) {
        console.error('Failed to upload blob URL to Cloudinary:', err);
        return '';
      }
    }

    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return trimmed;
    }
  }

  return '';
};

import {
  optimizeCloudinaryVideo,
  optimizeCloudinaryImage,
  optimizeCloudinaryThumbnail,
  optimizeMediaUrl,
} from '../lib/cloudinaryOptimizer';

export {
  optimizeCloudinaryVideo,
  optimizeCloudinaryImage,
  optimizeCloudinaryThumbnail,
  optimizeMediaUrl,
};

export const getOptimizedMediaUrl = (
  url?: string,
  _type: 'image' | 'video' = 'image'
): string => {
  if (!url) return '';
  if (_type === 'video') {
    return optimizeCloudinaryVideoUrl(url);
  }
  return optimizeCloudinaryImage(url);
};

/**
 * Validates external media URLs to prevent base64 (data:) or blob: strings
 * or overly long payloads from corrupting database state or exploding bandwidth/egress.
 */
export const isSafeExternalUrl = (url?: string): boolean => {
  if (!url) return true;
  if (typeof url !== 'string') return false;
  if (url.startsWith('data:') || url.startsWith('blob:')) return false;
  return (
    url.startsWith('https://res.cloudinary.com/') ||
    (url.startsWith('https://') && url.length < 500 && !url.includes('supabase.co/storage'))
  );
};
