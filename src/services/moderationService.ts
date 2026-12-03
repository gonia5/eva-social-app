// Automated Client-Side NSFW Detection Engine (Zero API Cost)
let nsfwModelPromise: Promise<any> | null = null;

// Dynamically load TensorFlow.js and NSFWJS from fast global CDNs
const loadNSFWModel = async () => {
  if (nsfwModelPromise) return nsfwModelPromise;

  nsfwModelPromise = (async () => {
    // Inject TensorFlow.js if not already present
    if (!(window as any).tf) {
      await new Promise<void>((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.10.0/dist/tf.min.js';
        s.onload = () => resolve();
        s.onerror = () => reject(new Error('فشل تحميل محرك الفحص'));
        document.head.appendChild(s);
      });
    }

    // Inject NSFWJS if not already present
    if (!(window as any).nsfwjs) {
      await new Promise<void>((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/nsfwjs@2.4.2/dist/nsfwjs.min.js';
        s.onload = () => resolve();
        s.onerror = () => reject(new Error('فشل تحميل نموذج فحص المحتوى'));
        document.head.appendChild(s);
      });
    }

    return (window as any).nsfwjs.load();
  })();

  return nsfwModelPromise;
};

// Check an image element or canvas for adult/pornographic content
const evaluateImageElement = async (
  element: HTMLImageElement | HTMLCanvasElement
): Promise<{ isSafe: boolean; reason?: string }> => {
  try {
    const model = await loadNSFWModel();
    const predictions: Array<{ className: string; probability: number }> =
      await model.classify(element);

    // Classifications: 'Porn', 'Hentai', 'Sexy', 'Drawing', 'Neutral'
    for (const pred of predictions) {
      if ((pred.className === 'Porn' || pred.className === 'Hentai') && pred.probability > 0.50) {
        return { isSafe: false, reason: 'محتوى إباحي صريح' };
      }
      if (pred.className === 'Sexy' && pred.probability > 0.85) {
        return { isSafe: false, reason: 'محتوى مخل بالآداب العامة' };
      }
    }

    return { isSafe: true };
  } catch (err) {
    console.warn('Silent NSFW check timeout/fallback:', err);
    return { isSafe: true }; // Fail-open gracefully if client network blocks CDN
  }
};

// 1. Check Image Safety
export const checkImageSafety = async (file: File): Promise<{ isSafe: boolean; reason?: string }> => {
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = async () => {
      try {
        const result = await evaluateImageElement(img);
        URL.revokeObjectURL(objectUrl);
        resolve(result);
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve({ isSafe: true });
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ isSafe: true });
    };

    img.src = objectUrl;
  });
};

// 2. Check Video Safety by extracting 3 keyframes (at 20%, 50%, and 80% duration)
export const checkVideoSafety = async (file: File): Promise<{ isSafe: boolean; reason?: string }> => {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    const objectUrl = URL.createObjectURL(file);
    video.src = objectUrl;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    const cleanUp = () => {
      URL.revokeObjectURL(objectUrl);
      video.remove();
      canvas.remove();
    };

    video.onloadedmetadata = async () => {
      const duration = video.duration || 3;
      const timestamps = [duration * 0.2, duration * 0.5, duration * 0.8];

      canvas.width = Math.min(video.videoWidth || 480, 480);
      canvas.height = Math.min(video.videoHeight || 640, 640);

      for (const time of timestamps) {
        // Seek to timestamp
        await new Promise<void>((r) => {
          video.currentTime = time;
          video.onseeked = () => r();
        });

        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const frameResult = await evaluateImageElement(canvas);
          if (!frameResult.isSafe) {
            cleanUp();
            resolve(frameResult);
            return;
          }
        }
      }

      cleanUp();
      resolve({ isSafe: true });
    };

    video.onerror = () => {
      cleanUp();
      resolve({ isSafe: true });
    };
  });
};
