export const DEV_QA_EMAIL = 'zad732105@gmail.com';
export const DEV_QA_USERNAME = 'zad732105';
export const BISHO_QA_MOCK_WATCHER_KEY = 'bisho_qa_mock_watcher';
export const BISHO_QA_MOCK_WATCHER_EVENT = 'bisho_qa_mock_watcher_changed';
export const BISHO_WATCH_XP_UPDATED_EVENT = 'bisho_watch_xp_updated';
export const DEV_LIVE_ERROR_TOAST_KEY = 'bisho_dev_live_error_toast';
export const BISHO_DEV_LIVE_TOAST_EVENT = 'bisho_dev_live_toast_changed';

export type DevQaLogCategory = 'network' | 'runtime' | 'media';

export type DevQaErrorSource =
  | 'FETCH'
  | 'SUPABASE'
  | 'MEDIA'
  | 'RUNTIME'
  | 'PROMISE'
  | 'CONSOLE'
  | 'REALTIME'
  | 'AUTH'
  | 'OPERATION';

export interface DevQaErrorEntry {
  id: string;
  timestamp: string;
  createdAtMs: number;
  category: DevQaLogCategory;
  source: DevQaErrorSource;
  operation: string;
  rawMessage: string;
  /** Compatibility alias matching rawMessage */
  message: string;
  arabicReason: string;
  status?: number;
  durationMs?: number;
  url?: string;
  errorCode?: string;
  detail?: string;
}

import {
  isAppOffline,
  isNetworkError,
  markNetworkFailure,
  markNetworkSuccess,
} from './supabaseResilience';

const MAX_ERROR_LOG_ENTRIES = 100;
let isErrorCaptureInitialized = false;
let errorBuffer: DevQaErrorEntry[] = [];
const errorListeners = new Set<() => void>();
let isInsideConsoleHook = false;
let lastPushedSignature = '';
let lastPushedAt = 0;
let lastNetworkBurstLogAt = 0;
const NETWORK_BURST_LOG_COOLDOWN_MS = 15_000;

function normalizeHandle(value: unknown): string {
  return String(value || '')
    .replace(/^@+/, '')
    .trim()
    .toLowerCase();
}

function normalizeEmail(value: unknown): string {
  return String(value || '')
    .trim()
    .toLowerCase();
}

/**
 * Robust developer/founder account check across ALL user & Supabase auth session fields:
 * Restricted exclusively to "zad732105@gmail.com" or "zad732105" (case-insensitive).
 */
export function checkIsDevAccount(user?: any, sessionOrEmail?: any): boolean {
  const sessionObj =
    sessionOrEmail && typeof sessionOrEmail === 'object' ? sessionOrEmail : null;
  const rawEmailArg =
    typeof sessionOrEmail === 'string' ? sessionOrEmail : sessionObj?.user?.email;

  const emails = [
    normalizeEmail(rawEmailArg),
    normalizeEmail(user?.email),
  ].filter(Boolean);

  if (emails.some((e) => e === DEV_QA_EMAIL)) {
    return true;
  }

  const meta = sessionObj?.user?.user_metadata;
  const usernames = [
    normalizeHandle(user?.username),
    normalizeHandle(user?.handle),
    normalizeHandle(meta?.username),
    normalizeHandle(meta?.user_name),
    normalizeHandle(meta?.preferred_username),
  ].filter(Boolean);

  return usernames.some((u) => u === DEV_QA_USERNAME);
}

/**
 * Reads the local QA mock watcher flag.
 * Strictly returns false for every non-developer account.
 */
export function getQaMockWatcherEnabled(user?: any, sessionOrEmail?: any): boolean {
  if (!checkIsDevAccount(user, sessionOrEmail) || typeof window === 'undefined') {
    return false;
  }
  try {
    return localStorage.getItem(BISHO_QA_MOCK_WATCHER_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Toggles the local QA mock watcher flag (strictly restricted to the developer account).
 */
export function setQaMockWatcherEnabled(
  enabled: boolean,
  user?: any,
  sessionOrEmail?: any
): boolean {
  if (!checkIsDevAccount(user, sessionOrEmail) || typeof window === 'undefined') {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem(BISHO_QA_MOCK_WATCHER_KEY);
      }
    } catch {}
    return false;
  }
  try {
    if (enabled) {
      localStorage.setItem(BISHO_QA_MOCK_WATCHER_KEY, '1');
    } else {
      localStorage.removeItem(BISHO_QA_MOCK_WATCHER_KEY);
    }
    window.dispatchEvent(
      new CustomEvent(BISHO_QA_MOCK_WATCHER_EVENT, { detail: { enabled } })
    );
    return enabled;
  } catch {
    return false;
  }
}

/**
 * Founder-only Live Error Toast preference (default ON for Founder, strictly false for everyone else).
 */
export function getLiveErrorToastEnabled(user?: any, sessionOrEmail?: any): boolean {
  if (!checkIsDevAccount(user, sessionOrEmail) || typeof window === 'undefined') {
    return false;
  }
  try {
    const val = localStorage.getItem(DEV_LIVE_ERROR_TOAST_KEY);
    return val !== '0';
  } catch {
    return true;
  }
}

export function setLiveErrorToastEnabled(
  enabled: boolean,
  user?: any,
  sessionOrEmail?: any
): boolean {
  if (!checkIsDevAccount(user, sessionOrEmail) || typeof window === 'undefined') {
    return false;
  }
  try {
    localStorage.setItem(DEV_LIVE_ERROR_TOAST_KEY, enabled ? '1' : '0');
    window.dispatchEvent(
      new CustomEvent(BISHO_DEV_LIVE_TOAST_EVENT, { detail: { enabled } })
    );
    return enabled;
  } catch {
    return enabled;
  }
}

function formatErrorTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function isViteHmrNoise(text: string): boolean {
  if (!text) return false;
  return (
    text.includes('closed without opened') ||
    text.includes('@vite/client') ||
    text.includes('[vite]') ||
    (text.includes('WebSocket') && text.includes('vite'))
  );
}

/**
 * Smart Instant Arabic Error Diagnosis Engine
 */
export function diagnoseErrorArabic(params: {
  rawMessage?: string;
  errorCode?: string;
  status?: number;
  category?: DevQaLogCategory;
  url?: string;
  detail?: string;
}): string {
  const code = String(params.errorCode || '').trim();
  const status = typeof params.status === 'number' ? params.status : undefined;
  const combined = `${code} ${params.rawMessage || ''} ${params.detail || ''} ${params.url || ''}`;
  const lower = combined.toLowerCase();

  if (
    code === '42501' ||
    lower.includes('row-level security') ||
    /\brls\b|violates row-level security policy|permission denied/i.test(lower)
  ) {
    return 'مشكلة صلاحيات قاعدة البيانات (RLS Policy)';
  }

  if (
    code.toUpperCase() === 'PGRST204' ||
    lower.includes('schema cache') ||
    /\bcolumn\b.*does not exist|could not find the .* column/i.test(lower)
  ) {
    return 'عمود ناقص أو غير محدث في جدول Supabase';
  }

  if (
    code === '23505' ||
    /duplicate key|unique constraint|already exists/i.test(lower)
  ) {
    return 'تكرار بيانات موجودة مسبقاً (Unique Constraint)';
  }

  if (
    code === '23503' ||
    /foreign key|violates foreign key/i.test(lower)
  ) {
    return 'مرجع بيانات غير موجود (Foreign Key)';
  }

  if (
    status === 401 ||
    code === '401' ||
    /\bjwt\b|\bauth\b|unauthorized|invalid token|refresh_token_not_found|session.*expired/i.test(
      lower
    )
  ) {
    return 'انتهت جلسة الدخول أو صلاحية التوكن';
  }

  if (status === 404 || code === '404' || /\b404\b|not found/i.test(lower)) {
    return 'الرابط أو الجدول غير موجود (404)';
  }

  if (
    status === 429 ||
    code === '429' ||
    /rate limit|too many requests|quota/i.test(lower)
  ) {
    return 'تم تجاوز حد الطلبات المسموح (Rate Limit)';
  }

  if (
    (status !== undefined && status >= 500 && status <= 504) ||
    /\b50[0-4]\b|internal server error|bad gateway|service unavailable|gateway timeout/i.test(
      lower
    )
  ) {
    return 'خطأ مؤقت في الخادم (Server Error)';
  }

  if (
    /failed to fetch|networkerror|network error|load failed|err_connection|err_internet|cors|cross-origin/i.test(
      lower
    )
  ) {
    return 'انقطاع في الاتصال بالإنترنت أو حظر CORS';
  }

  if (
    /webgl|vrm|three\.js|threejs|glb|gltf/i.test(lower) &&
    params.category !== 'media'
  ) {
    return 'خطأ في محرك الرسوميات ثلاثية الأبعاد (WebGL/3D)';
  }

  if (params.category === 'media') {
    return 'فشل تحميل ملف وسائط أو مجسم 3D';
  }

  if (status !== undefined && status >= 400) {
    return `فشل تنفيذ الطلب من الخادم (${status})`;
  }

  if (/channel_error|timed_out|realtime|websocket/i.test(lower)) {
    return 'تعطل أو انقطاع قناة البث اللحظي (Realtime)';
  }

  return 'خطأ برمجي غير متوقع أثناء تشغيل التطبيق';
}

function extractOperationLabel(rawUrl: string, method: string): string {
  const upperMethod = (method || 'GET').toUpperCase();
  try {
    const parsed = new URL(
      rawUrl,
      typeof window !== 'undefined' ? window.location.origin : 'https://app.local'
    );
    const path = parsed.pathname || '/';

    // Supabase REST API
    const restMatch = path.match(/\/rest\/v\d+\/([^/?#]+)/i);
    if (restMatch?.[1]) {
      return `Supabase: ${restMatch[1]} (${upperMethod})`;
    }

    // Supabase Storage
    const storageMatch = path.match(/\/storage\/v\d+\/object\/(?:public\/|sign\/|authenticated\/)?([^/?#]+)/i);
    if (storageMatch?.[1]) {
      return `Storage: ${storageMatch[1]} (${upperMethod})`;
    }
    if (path.includes('/storage/v')) {
      const action = path.split('/').filter(Boolean).pop() || 'storage';
      return `Storage: ${action} (${upperMethod})`;
    }

    // Supabase Auth
    const authMatch = path.match(/\/auth\/v\d+\/([^/?#]+)/i);
    if (authMatch?.[1]) {
      return `Auth: ${authMatch[1]} (${upperMethod})`;
    }

    // Supabase Edge Functions
    const fnMatch = path.match(/\/functions\/v\d+\/([^/?#]+)/i);
    if (fnMatch?.[1]) {
      return `EdgeFn: ${fnMatch[1]} (${upperMethod})`;
    }

    // Internal API routes
    if (path.startsWith('/api/')) {
      return `API: ${path.slice(4)} (${upperMethod})`;
    }

    // Media / 3D assets over fetch
    if (/\.(vrm|glb|gltf|mp4|webm|png|jpe?g|webp)(\?|#|$)/i.test(path)) {
      const file = path.split('/').pop() || path;
      return `تحميل ملف: ${file.slice(0, 32)}`;
    }

    const host = parsed.hostname || '';
    const shortPath = path.length > 34 ? `${path.slice(0, 34)}...` : path;
    return `API: ${host ? `${host}` : ''}${shortPath} (${upperMethod})`;
  } catch {
    return `طلب شبكة (${upperMethod})`;
  }
}

function emitErrorBufferChange(): void {
  errorListeners.forEach((listener) => {
    try {
      listener();
    } catch {}
  });
}

function pushLogEntry(input: {
  category: DevQaLogCategory;
  source: DevQaErrorSource;
  operation: string;
  rawMessage: string;
  arabicReason?: string;
  status?: number;
  durationMs?: number;
  url?: string;
  errorCode?: string;
  detail?: string;
}): void {
  const cleanMessage = String(input.rawMessage || 'Unknown error')
    .trim()
    .slice(0, 500);
  if (isViteHmrNoise(cleanMessage) || isViteHmrNoise(input.detail || '')) {
    return;
  }

  const cleanOperation = String(input.operation || 'عملية تطبيق').trim().slice(0, 120);
  const cleanDetail = input.detail
    ? String(input.detail).trim().slice(0, 1200)
    : undefined;
  const cleanUrl = input.url ? String(input.url).trim().slice(0, 400) : undefined;
  const cleanCode = input.errorCode
    ? String(input.errorCode).trim().slice(0, 48)
    : undefined;

  const sig = `${input.category}|${cleanOperation}|${cleanMessage}|${input.status || ''}`;
  const now = Date.now();
  if (sig === lastPushedSignature && now - lastPushedAt < 180) {
    return;
  }

  const isTransientNetDrop =
    input.category === 'network' &&
    !input.status &&
    (/failed to fetch|networkerror|load failed|network request failed|err_internet|err_network/i.test(
      cleanMessage
    ) ||
      isAppOffline());

  if (isTransientNetDrop) {
    if (now - lastNetworkBurstLogAt < NETWORK_BURST_LOG_COOLDOWN_MS) {
      return;
    }
    lastNetworkBurstLogAt = now;
  }

  lastPushedSignature = sig;
  lastPushedAt = now;

  const arabicReason =
    input.arabicReason ||
    diagnoseErrorArabic({
      rawMessage: cleanMessage,
      errorCode: cleanCode,
      status: input.status,
      category: input.category,
      url: cleanUrl,
      detail: cleanDetail,
    });

  const entry: DevQaErrorEntry = {
    id: `${now}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: formatErrorTime(new Date(now)),
    createdAtMs: now,
    category: input.category,
    source: input.source,
    operation: cleanOperation,
    rawMessage: cleanMessage,
    message: cleanMessage,
    arabicReason,
    status: input.status,
    durationMs:
      typeof input.durationMs === 'number' ? Math.round(input.durationMs) : undefined,
    url: cleanUrl,
    errorCode: cleanCode,
    detail: cleanDetail,
  };

  errorBuffer = [entry, ...errorBuffer].slice(0, MAX_ERROR_LOG_ENTRIES);
  emitErrorBufferChange();
}

export function recordDevQaError(
  message: string,
  detail?: string,
  source: DevQaErrorSource = 'CONSOLE'
): void {
  const category: DevQaLogCategory =
    source === 'FETCH' || source === 'SUPABASE' || source === 'REALTIME'
      ? 'network'
      : source === 'MEDIA'
        ? 'media'
        : 'runtime';

  pushLogEntry({
    category,
    source,
    operation: source === 'CONSOLE' ? 'Console Error' : source,
    rawMessage: message,
    detail,
  });
}

/**
 * Manual Operation Hook for Realtime channels, Auth flows, 3D loaders, or catch blocks.
 */
export function logAppOperationError(
  operation: string,
  err: unknown,
  extra?: {
    category?: DevQaLogCategory;
    source?: DevQaErrorSource;
    status?: number;
    url?: string;
    detail?: string;
    errorCode?: string;
  }
): void {
  let rawMessage = '';
  let errorCode = extra?.errorCode;
  let status = extra?.status;
  let detail = extra?.detail;

  if (err instanceof Error) {
    rawMessage = err.message || err.name;
    if (!detail && err.stack) {
      detail = err.stack.split('\n').slice(0, 4).join('\n').trim();
    }
  } else if (typeof err === 'string') {
    rawMessage = err;
  } else if (err && typeof err === 'object') {
    const obj = err as Record<string, any>;
    rawMessage = String(
      obj.message || obj.error_description || obj.error || obj.hint || JSON.stringify(obj)
    );
    if (!errorCode && obj.code) errorCode = String(obj.code);
    if (!status && typeof obj.status === 'number') status = obj.status;
    if (!detail) {
      const extraParts = [obj.details, obj.hint].filter(Boolean);
      if (extraParts.length > 0) detail = extraParts.join(' | ');
    }
  } else {
    rawMessage = String(err || 'Operation failed');
  }

  const inferredCategory: DevQaLogCategory =
    extra?.category ||
    (/3d|vrm|glb|media|image|video|audio/i.test(`${operation} ${rawMessage}`)
      ? 'media'
      : /supabase|realtime|auth|fetch|api|storage|network/i.test(
            `${operation} ${rawMessage}`
          )
        ? 'network'
        : 'runtime');

  const inferredSource: DevQaErrorSource =
    extra?.source ||
    (inferredCategory === 'media'
      ? 'MEDIA'
      : inferredCategory === 'network'
        ? 'OPERATION'
        : 'RUNTIME');

  queueMicrotask(() => {
    pushLogEntry({
      category: inferredCategory,
      source: inferredSource,
      operation,
      rawMessage,
      status,
      url: extra?.url,
      errorCode,
      detail,
    });
  });
}

function formatConsoleArgs(args: unknown[]): {
  message: string;
  detail?: string;
  errorCode?: string;
} {
  const parts: string[] = [];
  let detail: string | undefined;
  let errorCode: string | undefined;

  for (const arg of args) {
    if (arg instanceof Error) {
      parts.push(arg.message || arg.name);
      if (!detail && arg.stack) {
        detail = arg.stack.split('\n').slice(0, 4).join('\n').trim();
      }
    } else if (typeof arg === 'string') {
      if (arg.trim()) parts.push(arg.trim());
    } else if (arg && typeof arg === 'object') {
      const obj = arg as Record<string, any>;
      if (!errorCode && obj.code) errorCode = String(obj.code);
      try {
        parts.push(JSON.stringify(arg));
      } catch {
        parts.push(String(arg));
      }
    } else if (arg !== undefined) {
      parts.push(String(arg));
    }
  }

  return {
    message: parts.join(' ').trim() || 'console.error',
    detail,
    errorCode,
  };
}

/**
 * Global Singleton Logger (`devLogger`) initialized once at app boot.
 * Zero interference: never modifies, delays, or swallows normal fetch responses or promises.
 */
export const devLogger = {
  init(): void {
    if (isErrorCaptureInitialized || typeof window === 'undefined') return;
    isErrorCaptureInitialized = true;

    // 1. Network & Supabase Interceptor (safe window.fetch wrapper)
    try {
      if (typeof window.fetch === 'function') {
        const origFetch = window.fetch.bind(window);

        const wrappedFetch = async (
          input: RequestInfo | URL,
          init?: RequestInit
        ): Promise<Response> => {
          const start = performance.now();
          let urlStr = '';
          let method = init?.method || 'GET';

          try {
            if (typeof input === 'string') {
              urlStr = input;
            } else if (input instanceof URL) {
              urlStr = input.toString();
            } else if (input && typeof input === 'object' && 'url' in input) {
              urlStr = String(input.url || '');
              if (!init?.method && 'method' in input && input.method) {
                method = String(input.method);
              }
            }
          } catch {}

          const operation = extractOperationLabel(urlStr, method);
          const isSupabase = /supabase\.(co|in|net)|\/rest\/v\d|\/storage\/v\d|\/auth\/v\d/i.test(
            urlStr
          );

          try {
            const res = await origFetch(input, init);
            const durationMs = Math.round(performance.now() - start);
            if (res.ok && isSupabase) {
              markNetworkSuccess('global');
            }

            if (!res.ok && res.status >= 400 && res.status <= 599) {
              // Clone asynchronously without ever delaying or altering the original response
              const cloned = res.clone();
              const status = res.status;
              const statusText = res.statusText || '';
              const isMediaAsset = /\.(vrm|glb|gltf|mp4|webm|png|jpe?g|webp|svg)(\?|#|$)/i.test(
                urlStr
              );

              void (async () => {
                try {
                  const bodyText = await cloned.text().catch(() => '');
                  let rawMessage = statusText ? `HTTP ${status} ${statusText}` : `HTTP ${status}`;
                  let errorCode = String(status);
                  const detailParts: string[] = [`URL: ${urlStr}`];

                  if (bodyText) {
                    try {
                      const parsed = JSON.parse(bodyText);
                      if (parsed && typeof parsed === 'object') {
                        if (parsed.code) errorCode = String(parsed.code);
                        const msgCandidate =
                          parsed.message ||
                          parsed.error_description ||
                          parsed.error ||
                          parsed.msg;
                        if (msgCandidate) {
                          rawMessage = String(msgCandidate);
                        }
                        if (parsed.details) detailParts.push(`Details: ${parsed.details}`);
                        if (parsed.hint) detailParts.push(`Hint: ${parsed.hint}`);
                      }
                    } catch {
                      detailParts.push(`Body: ${bodyText.slice(0, 400)}`);
                    }
                  }

                  pushLogEntry({
                    category: isMediaAsset ? 'media' : 'network',
                    source: isMediaAsset ? 'MEDIA' : isSupabase ? 'SUPABASE' : 'FETCH',
                    operation,
                    rawMessage,
                    status,
                    durationMs,
                    url: urlStr,
                    errorCode,
                    detail: detailParts.join('\n'),
                  });
                } catch {}
              })();
            }

            return res;
          } catch (err: any) {
            const durationMs = Math.round(performance.now() - start);
            const errName = String(err?.name || '');
            const errMsg = String(err?.message || err || 'Network failure');

            // Skip benign user/component cancellation aborts unless explicit timeout
            if (errName !== 'AbortError' || /timeout|timed out/i.test(errMsg)) {
              const shouldLogNetErr = !isNetworkError(err) && !isAppOffline()
                ? true
                : markNetworkFailure(err, isSupabase ? 'supabase_fetch' : 'fetch');
              if (shouldLogNetErr) {
                const isMediaAsset = /\.(vrm|glb|gltf|mp4|webm|png|jpe?g|webp|svg)(\?|#|$)/i.test(
                  urlStr
                );
                queueMicrotask(() => {
                  pushLogEntry({
                    category: isMediaAsset ? 'media' : 'network',
                    source: isMediaAsset ? 'MEDIA' : isSupabase ? 'SUPABASE' : 'FETCH',
                    operation,
                    rawMessage: errMsg,
                    durationMs,
                    url: urlStr,
                    errorCode: errName || undefined,
                    detail: `URL: ${urlStr}\nError: ${errMsg}`,
                  });
                });
              }
            }

            throw err;
          }
        };

        const ownDesc = Object.getOwnPropertyDescriptor(window, 'fetch');
        if (!ownDesc || ownDesc.configurable) {
          Object.defineProperty(window, 'fetch', {
            value: wrappedFetch,
            configurable: true,
            writable: true,
            enumerable: ownDesc ? ownDesc.enumerable : true,
          });
        } else if (ownDesc.writable && !ownDesc.get) {
          window.fetch = wrappedFetch;
        } else if (
          typeof Window !== 'undefined' &&
          Window.prototype &&
          Object.getOwnPropertyDescriptor(Window.prototype, 'fetch')?.configurable
        ) {
          Object.defineProperty(Window.prototype, 'fetch', {
            value: wrappedFetch,
            configurable: true,
            writable: true,
            enumerable: true,
          });
        }
      }
    } catch {
      // Never block app startup if host freezes or locks window.fetch
    }

    // 2. Capture-phase Global Error Listener (Media/3D/Asset failures + JS Runtime errors)
    window.addEventListener(
      'error',
      (event: Event) => {
        const target = event?.target as HTMLElement | null;

        // Resource load failure (<img>, <video>, <audio>, <script>, <link>, <source>)
        if (target && target !== (window as unknown as HTMLElement)) {
          const tag = String(target.tagName || '').toUpperCase();
          if (['IMG', 'VIDEO', 'AUDIO', 'SCRIPT', 'SOURCE', 'LINK'].includes(tag)) {
            const assetUrl = String(
              (target as any).currentSrc ||
                (target as any).src ||
                (target as any).href ||
                ''
            ).trim();
            if (!assetUrl || assetUrl.startsWith('data:image/svg+xml') || isViteHmrNoise(assetUrl)) {
              return;
            }
            const lowerUrl = assetUrl.toLowerCase();
            const is3dAsset = /\.(vrm|glb|gltf)(\?|#|$)/i.test(lowerUrl);
            const fileName = assetUrl.split('/').pop()?.split('?')[0] || tag;
            const opLabel = is3dAsset
              ? `مجسم 3D: ${fileName.slice(0, 32)}`
              : tag === 'IMG'
                ? `تحميل صورة: ${fileName.slice(0, 32)}`
                : tag === 'VIDEO'
                  ? `تحميل فيديو: ${fileName.slice(0, 32)}`
                  : tag === 'AUDIO'
                    ? `تحميل صوت: ${fileName.slice(0, 32)}`
                    : `تحميل مورد (${tag}): ${fileName.slice(0, 32)}`;

            queueMicrotask(() => {
              pushLogEntry({
                category: 'media',
                source: 'MEDIA',
                operation: opLabel,
                rawMessage: `Failed to load <${tag.toLowerCase()}> asset`,
                arabicReason: 'فشل تحميل ملف وسائط أو مجسم 3D',
                url: assetUrl,
                detail: `Element: <${tag.toLowerCase()}>\nURL: ${assetUrl}`,
              });
            });
            return;
          }
        }

        // JS Runtime Error
        const errEvt = event as ErrorEvent;
        const msg =
          errEvt?.error?.message || errEvt?.message || 'Uncaught runtime error';
        if (isViteHmrNoise(msg) || isViteHmrNoise(errEvt?.filename || '')) {
          return;
        }
        const loc = errEvt?.filename
          ? `${errEvt.filename.split('/').pop() || errEvt.filename}:${errEvt.lineno || 0}:${errEvt.colno || 0}`
          : undefined;
        const stack = errEvt?.error?.stack
          ? String(errEvt.error.stack).split('\n').slice(0, 5).join('\n')
          : undefined;

        queueMicrotask(() => {
          pushLogEntry({
            category: 'runtime',
            source: 'RUNTIME',
            operation: 'JavaScript Runtime',
            rawMessage: msg,
            url: errEvt?.filename || undefined,
            detail: [loc ? `Location: ${loc}` : '', stack].filter(Boolean).join('\n'),
          });
        });
      },
      true
    );

    // 3. Unhandled Promise Rejection Listener
    window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
      const reason = event?.reason;
      let msg = 'Unhandled promise rejection';
      let detail: string | undefined;
      let errorCode: string | undefined;

      if (reason instanceof Error) {
        msg = reason.message || reason.name || msg;
        detail = reason.stack?.split('\n').slice(0, 5).join('\n').trim();
      } else if (typeof reason === 'string') {
        msg = reason;
      } else if (reason && typeof reason === 'object') {
        const obj = reason as Record<string, any>;
        msg = String(obj.message || obj.error || JSON.stringify(obj));
        if (obj.code) errorCode = String(obj.code);
      }

      if (isViteHmrNoise(msg) || isViteHmrNoise(detail || '')) {
        return;
      }

      queueMicrotask(() => {
        pushLogEntry({
          category: 'runtime',
          source: 'PROMISE',
          operation: 'Unhandled Promise',
          rawMessage: msg,
          errorCode,
          detail,
        });
      });
    });

    // 4. Console Error Hook (Zero recursion)
    try {
      const origConsoleError = console.error.bind(console);
      console.error = (...args: any[]) => {
        origConsoleError(...args);
        if (isInsideConsoleHook) return;
        isInsideConsoleHook = true;
        try {
          const { message, detail, errorCode } = formatConsoleArgs(args);
          if (!isViteHmrNoise(message)) {
            const is3dMsg = /BishoAnime3D|VRM|WebGL|THREE/i.test(message);
            const isSupabaseMsg = /supabase|realtime|auth|session/i.test(message);
            queueMicrotask(() => {
              pushLogEntry({
                category: is3dMsg ? 'media' : isSupabaseMsg ? 'network' : 'runtime',
                source: is3dMsg ? 'MEDIA' : isSupabaseMsg ? 'SUPABASE' : 'CONSOLE',
                operation: is3dMsg
                  ? 'محرك 3D (VRM/WebGL)'
                  : isSupabaseMsg
                    ? 'Supabase / Auth'
                    : 'Console Error',
                rawMessage: message,
                errorCode,
                detail,
              });
            });
          }
        } catch {} finally {
          isInsideConsoleHook = false;
        }
      };
    } catch {}
  },

  getLogs(): DevQaErrorEntry[] {
    return errorBuffer;
  },

  clear(): void {
    errorBuffer = [];
    emitErrorBufferChange();
  },

  subscribe(listener: () => void): () => void {
    errorListeners.add(listener);
    return () => {
      errorListeners.delete(listener);
    };
  },

  logOperation: logAppOperationError,
};

export function initDevQaErrorCapture(): void {
  devLogger.init();
}

export function getDevQaErrorLogs(): DevQaErrorEntry[] {
  return devLogger.getLogs();
}

export function clearDevQaErrorLogs(): void {
  devLogger.clear();
}

export function subscribeDevQaErrorLogs(listener: () => void): () => void {
  return devLogger.subscribe(listener);
}
