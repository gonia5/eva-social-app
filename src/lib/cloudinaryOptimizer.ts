/**
 * Cloudinary Instant CDN Compression Helper
 * Transforms raw media URLs before rendering for maximum speed,
 * zero stutter, and instant loading like Instagram.
 */

/**
 * Optimizes video URL by injecting:
 * f_auto,q_auto:eco,w_720,c_limit,vc_h264
 */
export const optimizeCloudinaryVideo = (url?: string): string => {
  if (!url || typeof url !== 'string') return '';
  if (!url.includes('res.cloudinary.com') || !url.includes('/upload/')) return url;

  const targetTransform = 'f_auto,q_auto:eco,w_720,c_limit,vc_h264';
  if (url.includes(targetTransform)) return url;

  const uploadIndex = url.indexOf('/upload/');
  const afterUpload = url.substring(uploadIndex + '/upload/'.length);

  const firstSlashIndex = afterUpload.indexOf('/');
  if (firstSlashIndex !== -1) {
    const segment = afterUpload.substring(0, firstSlashIndex);
    if (segment.includes(',') || /^(f_|q_|w_|c_|vc_|so_)/.test(segment)) {
      return (
        url.substring(0, uploadIndex + '/upload/'.length) +
        targetTransform +
        '/' +
        afterUpload.substring(firstSlashIndex + 1)
      );
    }
  }

  return url.replace('/upload/', `/upload/${targetTransform}/`);
};

/**
 * Optimizes image URL by injecting:
 * f_auto,q_auto:good,w_800,c_limit
 */
export const optimizeCloudinaryImage = (url?: string): string => {
  if (!url || typeof url !== 'string') return '';
  if (!url.includes('res.cloudinary.com') || !url.includes('/upload/')) return url;

  const targetTransform = 'f_auto,q_auto:good,w_800,c_limit';
  if (url.includes(targetTransform)) return url;

  const uploadIndex = url.indexOf('/upload/');
  const afterUpload = url.substring(uploadIndex + '/upload/'.length);

  const firstSlashIndex = afterUpload.indexOf('/');
  if (firstSlashIndex !== -1) {
    const segment = afterUpload.substring(0, firstSlashIndex);
    if (segment.includes(',') || /^(f_|q_|w_|c_|vc_|so_)/.test(segment)) {
      return (
        url.substring(0, uploadIndex + '/upload/'.length) +
        targetTransform +
        '/' +
        afterUpload.substring(firstSlashIndex + 1)
      );
    }
  }

  return url.replace('/upload/', `/upload/${targetTransform}/`);
};

/**
 * Generates an optimized video/image poster thumbnail by injecting:
 * so_0,f_auto,q_auto:eco,w_480,c_limit with .jpg extension
 */
export const optimizeCloudinaryThumbnail = (url?: string): string => {
  if (!url || typeof url !== 'string') return '';
  if (!url.includes('res.cloudinary.com')) {
    return url.replace(/\.[^/.]+$/, '.jpg');
  }

  const targetTransform = 'so_0,f_auto,q_auto:eco,w_480,c_limit';
  const uploadIndex = url.indexOf('/upload/');
  let transformed = url;

  if (uploadIndex !== -1) {
    const afterUpload = url.substring(uploadIndex + '/upload/'.length);
    const firstSlashIndex = afterUpload.indexOf('/');
    if (firstSlashIndex !== -1) {
      const segment = afterUpload.substring(0, firstSlashIndex);
      if (segment.includes(',') || /^(f_|q_|w_|c_|vc_|so_)/.test(segment)) {
        transformed =
          url.substring(0, uploadIndex + '/upload/'.length) +
          targetTransform +
          '/' +
          afterUpload.substring(firstSlashIndex + 1);
      } else {
        transformed = url.replace('/upload/', `/upload/${targetTransform}/`);
      }
    } else {
      transformed = url.replace('/upload/', `/upload/${targetTransform}/`);
    }
  }

  // Ensure .jpg extension for instant frame delivery
  return transformed.replace(/\.[^/.]+$/, '.jpg');
};

/**
 * Universal media optimizer
 */
export const optimizeMediaUrl = (
  url?: string,
  type: 'video' | 'image' | 'thumbnail' = 'image'
): string => {
  if (!url) return '';
  if (type === 'video') return optimizeCloudinaryVideo(url);
  if (type === 'thumbnail') return optimizeCloudinaryThumbnail(url);
  return optimizeCloudinaryImage(url);
};

export default {
  optimizeCloudinaryVideo,
  optimizeCloudinaryImage,
  optimizeCloudinaryThumbnail,
  optimizeMediaUrl,
};
