import imageCompression from 'browser-image-compression';

export interface CompressImageOptions {
  maxSizeMB?: number;
  maxWidthOrHeight?: number;
  useWebWorker?: boolean;
  initialQuality?: number;
  fileType?: 'image/webp' | 'image/jpeg' | 'image/png';
}

let cachedWebPSupport: boolean | null = null;
const compressedFiles = new WeakSet<File>();

/**
 * Detects whether the current browser canvas encoder supports WebP output.
 */
export function isWebPSupported(): boolean {
  if (cachedWebPSupport !== null) return cachedWebPSupport;
  if (typeof document === 'undefined') {
    cachedWebPSupport = false;
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    if (canvas.getContext && canvas.getContext('2d')) {
      cachedWebPSupport = canvas.toDataURL('image/webp').startsWith('data:image/webp');
      return cachedWebPSupport;
    }
  } catch {
    // Ignore canvas probe errors
  }
  cachedWebPSupport = false;
  return false;
}

/**
 * Native HTML5 Canvas fallback if browser-image-compression or WebWorker fails.
 */
async function compressWithCanvasFallback(
  file: File,
  targetType: string,
  targetExt: string,
  maxWidthOrHeight: number,
  quality: number
): Promise<File> {
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        let width = img.naturalWidth || img.width || maxWidthOrHeight;
        let height = img.naturalHeight || img.height || maxWidthOrHeight;

        if (width > maxWidthOrHeight || height > maxWidthOrHeight) {
          if (width > height) {
            height = Math.round((height * maxWidthOrHeight) / width);
            width = maxWidthOrHeight;
          } else {
            width = Math.round((width * maxWidthOrHeight) / height);
            height = maxWidthOrHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file);
              return;
            }
            const baseName = (file.name || 'image').replace(/\.[^/.]+$/, '');
            const outputType = blob.type || targetType;
            const outputExt = outputType.includes('webp') ? '.webp' : targetExt;
            const compressed = new File([blob], `${baseName}${outputExt}`, {
              type: outputType,
              lastModified: Date.now(),
            });
            const result =
              compressed.size > 0 && (compressed.size < file.size || file.size > 500 * 1024)
                ? compressed
                : file;
            compressedFiles.add(result);
            resolve(result);
          },
          targetType,
          quality
        );
      } catch {
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

/**
 * Smart client-side "visually lossless" image compression for social uploads
 * (Stories, Posts, Avatars, Chat Media).
 *
 * Defaults:
 * - maxSizeMB: 0.5 (500KB)
 * - maxWidthOrHeight: 1920 (Standard HD)
 * - useWebWorker: true
 * - fileType: 'image/webp' if supported, otherwise 'image/jpeg' at 0.8 quality
 */
export async function compressImage(
  file: File,
  customOptions: CompressImageOptions = {}
): Promise<File> {
  if (
    !file ||
    compressedFiles.has(file) ||
    !file.type ||
    !file.type.startsWith('image/') ||
    file.type === 'image/gif' ||
    file.type === 'image/svg+xml'
  ) {
    return file;
  }

  const webpSupported = isWebPSupported();
  const targetType = customOptions.fileType ?? (webpSupported ? 'image/webp' : 'image/jpeg');
  const targetExt = targetType === 'image/webp' ? '.webp' : targetType === 'image/png' ? '.png' : '.jpg';
  const maxSizeMB = customOptions.maxSizeMB ?? 0.5;
  const maxWidthOrHeight = customOptions.maxWidthOrHeight ?? 1920;
  const useWebWorker = customOptions.useWebWorker ?? true;
  const initialQuality = customOptions.initialQuality ?? 0.8;

  try {
    const compressedBlob = await imageCompression(file, {
      maxSizeMB,
      maxWidthOrHeight,
      useWebWorker,
      fileType: targetType,
      initialQuality,
    });

    const baseName = (file.name || 'image').replace(/\.[^/.]+$/, '');
    const outputType = compressedBlob.type || targetType;
    const outputExt = outputType.includes('webp')
      ? '.webp'
      : outputType.includes('png')
      ? '.png'
      : '.jpg';

    const compressedFile = new File([compressedBlob], `${baseName}${outputExt}`, {
      type: outputType,
      lastModified: Date.now(),
    });

    if (
      compressedFile.size > 0 &&
      (compressedFile.size < file.size || file.size > maxSizeMB * 1024 * 1024)
    ) {
      compressedFiles.add(compressedFile);
      return compressedFile;
    }
    compressedFiles.add(file);
    return file;
  } catch (error) {
    console.warn('browser-image-compression fallback to canvas:', error);
    return await compressWithCanvasFallback(
      file,
      targetType,
      targetExt,
      maxWidthOrHeight,
      initialQuality
    );
  }
}
