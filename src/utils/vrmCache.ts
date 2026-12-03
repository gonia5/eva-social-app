import { getGatewayUrls } from '../lib/characterStudio';

export const VRM_CACHE_NAME = 'bisho-vrm-cache-v1';

// Layer 1: Instant 0ms in-session ArrayBuffer cache
const memoryBufferCache = new Map<string, ArrayBuffer>();
const knownCachedUrls = new Set<string>();
const cacheListeners = new Set<() => void>();

function emitCacheChange(): void {
  cacheListeners.forEach((listener) => {
    try {
      listener();
    } catch {}
  });
}

function markUrlCached(url?: string | null): void {
  if (!url || typeof url !== 'string') return;
  if (!knownCachedUrls.has(url)) {
    knownCachedUrls.add(url);
    emitCacheChange();
  }
}

function createAbortError(): DOMException {
  return new DOMException('The operation was aborted.', 'AbortError');
}

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  return (err as any).name === 'AbortError';
}

export function isVrmCached(url?: string | null): boolean {
  if (!url) return false;
  return memoryBufferCache.has(url) || knownCachedUrls.has(url);
}

export function subscribeVrmCache(listener: () => void): () => void {
  cacheListeners.add(listener);
  return () => {
    cacheListeners.delete(listener);
  };
}

/**
 * Hydrates `knownCachedUrls` from persistent Browser Cache Storage (`bisho-vrm-cache-v1`)
 * so UI badges (`⚡`) reflect locally cached models immediately across reloads.
 */
export async function hydrateVrmCachedSet(urls: string[]): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  const cleanUrls = urls.filter((u) => typeof u === 'string' && u.startsWith('http'));
  if (cleanUrls.length === 0) return;

  try {
    const cache = await window.caches.open(VRM_CACHE_NAME);
    let changed = false;
    await Promise.all(
      cleanUrls.map(async (u) => {
        if (knownCachedUrls.has(u) || memoryBufferCache.has(u)) return;
        const match = await cache.match(u);
        if (match) {
          knownCachedUrls.add(u);
          changed = true;
        }
      })
    );
    if (changed) emitCacheChange();
  } catch {}
}

async function openPersistentVrmCache(): Promise<Cache | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    return await window.caches.open(VRM_CACHE_NAME);
  } catch {
    return null;
  }
}

async function storeInPersistentCache(
  cache: Cache | null,
  cacheKeys: string[],
  buffer: ArrayBuffer,
  contentType: string
): Promise<void> {
  if (!cache) return;
  for (const key of cacheKeys) {
    if (!key || !key.startsWith('http')) continue;
    try {
      const response = new Response(buffer, {
        status: 200,
        statusText: 'OK',
        headers: {
          'Content-Type': contentType || 'model/gltf-binary',
          'Content-Length': String(buffer.byteLength),
        },
      });
      await cache.put(key, response);
    } catch {}
  }
}

async function fetchUrlWithStreamingProgress(
  targetUrl: string,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal
): Promise<{ buffer: ArrayBuffer; contentType: string }> {
  if (signal?.aborted) throw createAbortError();

  const response = await fetch(targetUrl, { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const contentType = response.headers.get('Content-Type') || 'model/gltf-binary';
  const totalBytes = Number(response.headers.get('Content-Length') || 0);

  if (!response.body || typeof response.body.getReader !== 'function') {
    const buffer = await response.arrayBuffer();
    if (signal?.aborted) throw createAbortError();
    onProgress?.(100);
    return { buffer, contentType };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let receivedBytes = 0;
  let lastReportedPct = 6;

  try {
    while (true) {
      if (signal?.aborted) {
        try {
          await reader.cancel();
        } catch {}
        throw createAbortError();
      }

      const { done, value } = await reader.read();
      if (done) break;

      if (value && value.byteLength > 0) {
        chunks.push(value);
        receivedBytes += value.byteLength;

        if (onProgress) {
          let pct: number;
          if (totalBytes > 0) {
            pct = Math.min(99, Math.max(8, Math.round((receivedBytes / totalBytes) * 100)));
          } else {
            pct = Math.min(
              95,
              Math.max(10, Math.round(14 + 80 * (1 - Math.exp(-receivedBytes / (8 * 1024 * 1024)))))
            );
          }
          if (pct > lastReportedPct) {
            lastReportedPct = pct;
            onProgress(pct);
          }
        }
      }
    }
  } catch (err) {
    try {
      await reader.cancel();
    } catch {}
    if (signal?.aborted || isAbortError(err)) {
      throw createAbortError();
    }
    throw err;
  }

  if (signal?.aborted) throw createAbortError();

  const merged = new Uint8Array(receivedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { buffer: merged.buffer, contentType };
}

function buildCandidateGatewayList(
  urlOrList: string | string[],
  fallbackOrList?: string | string[] | null
): string[] {
  const rawList: string[] = [];
  if (Array.isArray(urlOrList)) {
    rawList.push(...urlOrList);
  } else if (urlOrList) {
    rawList.push(urlOrList);
  }
  if (Array.isArray(fallbackOrList)) {
    rawList.push(...fallbackOrList);
  } else if (fallbackOrList) {
    rawList.push(fallbackOrList);
  }

  const deduped: string[] = [];
  for (const raw of rawList) {
    for (const resolved of getGatewayUrls(raw)) {
      if (resolved && !deduped.includes(resolved)) {
        deduped.push(resolved);
      }
    }
  }
  return deduped;
}

/**
 * Two-Layer Persistent VRM Loader with Multi-Gateway Fallback:
 * 1. In-memory Map (`0ms`) across all gateway aliases
 * 2. Persistent Cache Storage (`bisho-vrm-cache-v1`) across all gateway aliases
 * 3. Streaming fetch sequentially across all gateway URLs + AbortController cancellation
 */
export async function fetchVrmBuffer(
  urlOrList: string | string[],
  fallbackOrList?: string | string[] | null,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  if (signal?.aborted) throw createAbortError();

  const candidateUrls = buildCandidateGatewayList(urlOrList, fallbackOrList);
  const primary = candidateUrls[0] || '';
  if (!primary) {
    throw new Error('Missing VRM URL');
  }

  // Layer 1: In-Memory Map (0ms)
  for (const cand of candidateUrls) {
    const memHit = memoryBufferCache.get(cand);
    if (memHit && memHit.byteLength > 0) {
      memoryBufferCache.set(primary, memHit);
      markUrlCached(primary);
      markUrlCached(cand);
      onProgress?.(100);
      return memHit;
    }
  }

  // Layer 2: Persistent Browser Cache Storage (`bisho-vrm-cache-v1`)
  const cache = await openPersistentVrmCache();
  if (signal?.aborted) throw createAbortError();

  if (cache) {
    try {
      for (const cand of candidateUrls) {
        if (!cand.startsWith('http')) continue;
        const cachedMatch = await cache.match(cand);
        if (signal?.aborted) throw createAbortError();
        if (cachedMatch) {
          const cachedBuffer = await cachedMatch.arrayBuffer();
          if (signal?.aborted) throw createAbortError();
          if (cachedBuffer.byteLength > 0) {
            memoryBufferCache.set(primary, cachedBuffer);
            memoryBufferCache.set(cand, cachedBuffer);
            markUrlCached(primary);
            markUrlCached(cand);
            onProgress?.(100);
            return cachedBuffer;
          }
        }
      }
    } catch (err) {
      if (signal?.aborted || isAbortError(err)) throw createAbortError();
    }
  }

  // Layer 3: Streaming Network Fetch across every gateway in sequence
  let lastError: unknown = new Error('Failed to fetch VRM');

  for (const targetUrl of candidateUrls) {
    if (signal?.aborted) throw createAbortError();
    try {
      const { buffer, contentType } = await fetchUrlWithStreamingProgress(
        targetUrl,
        onProgress,
        signal
      );
      if (buffer.byteLength <= 0) {
        throw new Error('Empty VRM buffer');
      }

      memoryBufferCache.set(primary, buffer);
      if (targetUrl !== primary) {
        memoryBufferCache.set(targetUrl, buffer);
      }

      const keysToCache =
        targetUrl === primary ? [primary] : [primary, targetUrl];
      await storeInPersistentCache(cache, keysToCache, buffer, contentType);

      markUrlCached(primary);
      if (targetUrl !== primary) markUrlCached(targetUrl);
      onProgress?.(100);
      return buffer;
    } catch (err) {
      if (signal?.aborted || isAbortError(err)) {
        throw createAbortError();
      }
      lastError = err;
    }
  }

  throw lastError;
}

/**
 * Low-priority sequential background prefetcher for `bisho-vrm-cache-v1`.
 * Silently exits on AbortError or transient failure without disturbing devLogger.
 */
export async function prefetchVrmToCache(
  url: string,
  fallbackUrl?: string | string[] | null,
  signal?: AbortSignal
): Promise<ArrayBuffer | null> {
  if (!url || signal?.aborted) return null;
  if (isVrmCached(url)) {
    return memoryBufferCache.get(url) || null;
  }

  try {
    return await fetchVrmBuffer(url, fallbackUrl, undefined, signal);
  } catch {
    // Background prefetch failures or aborts are intentionally silent
    return null;
  }
}

/**
 * Extracts and compresses an embedded VRM GLB thumbnail into a compact 3:4 WebP data URL
 * so built-in models display real character portraits before/after first render.
 */
export async function extractEmbeddedVrmThumbnailWebp(
  buffer: ArrayBuffer
): Promise<string | null> {
  if (typeof document === 'undefined' || !buffer || buffer.byteLength < 28) {
    return null;
  }
  try {
    const dv = new DataView(buffer);
    // GLB magic 'glTF' = 0x46546c67
    if (dv.getUint32(0, true) !== 0x46546c67) return null;
    const jsonLen = dv.getUint32(12, true);
    if (20 + jsonLen + 8 > buffer.byteLength) return null;

    const jsonStr = new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLen));
    const gltf = JSON.parse(jsonStr);
    const binHeaderOffset = 20 + jsonLen;
    const binStart = binHeaderOffset + 8;

    let imageIndex: number | undefined = gltf?.extensions?.VRMC_vrm?.meta?.thumbnailImage;
    if (typeof imageIndex !== 'number') {
      const texIdx = gltf?.extensions?.VRM?.meta?.texture;
      if (typeof texIdx === 'number') {
        imageIndex = gltf?.textures?.[texIdx]?.source;
      }
    }
    if (typeof imageIndex !== 'number') return null;

    const imgDef = gltf?.images?.[imageIndex];
    if (!imgDef || typeof imgDef.bufferView !== 'number') return null;

    const bv = gltf?.bufferViews?.[imgDef.bufferView];
    if (!bv || typeof bv.byteLength !== 'number') return null;

    const start = binStart + (bv.byteOffset || 0);
    const end = start + bv.byteLength;
    if (end > buffer.byteLength) return null;

    const mime = typeof imgDef.mimeType === 'string' ? imgDef.mimeType : 'image/png';
    const blob = new Blob([buffer.slice(start, end)], { type: mime });
    const objUrl = URL.createObjectURL(blob);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Embedded VRM thumb decode error'));
        el.src = objUrl;
      });

      const targetW = 192;
      const targetH = 256;
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      // Subtle Pearl-Mist backing behind transparent VRoid portrait PNGs
      const grad = ctx.createRadialGradient(
        targetW * 0.45,
        targetH * 0.38,
        12,
        targetW * 0.5,
        targetH * 0.5,
        targetH * 0.72
      );
      grad.addColorStop(0, '#E6E8F2');
      grad.addColorStop(0.55, '#BCC1D2');
      grad.addColorStop(1, '#848AA0');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, targetW, targetH);

      // Cover-crop centering horizontally and biased slightly toward top of portrait
      const scale = Math.max(targetW / Math.max(img.width, 1), targetH / Math.max(img.height, 1));
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const dx = (targetW - drawW) * 0.5;
      const dy = (targetH - drawH) * 0.25;
      ctx.drawImage(img, dx, dy, drawW, drawH);

      const webp = canvas.toDataURL('image/webp', 0.82);
      return webp.startsWith('data:image/') ? webp : null;
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  } catch {
    return null;
  }
}
