// Central Supabase network resilience, offline cooldown, and schema-capability guard
// Prevents repeated TypeError: Failed to fetch storms and repeated HTTP 400 missing-column/table queries.

const DEFAULT_NETWORK_COOLDOWN_MS = 12_000;
const NETWORK_DIAGNOSTIC_COOLDOWN_MS = 15_000;

const globalCooldownUntilByScope = new Map<string, number>();
const lastDiagnosticLogAtByKey = new Map<string, number>();
const unsupportedTables = new Set<string>();
const unsupportedColumns = new Set<string>(); // `${table}::${column}`
const pendingDebounceTimers = new Map<string, number>();

let onlineListenerRegistered = false;

function ensureOnlineResetListener(): void {
  if (onlineListenerRegistered || typeof window === 'undefined') return;
  onlineListenerRegistered = true;
  try {
    window.addEventListener('online', () => {
      globalCooldownUntilByScope.clear();
    });
  } catch {}
}

export function isAppOffline(): boolean {
  try {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  } catch {
    return false;
  }
}

export function isNetworkError(err: unknown): boolean {
  if (!err) return false;
  const msg = String((err as any)?.message || err || '').toLowerCase();
  const name = String((err as any)?.name || '').toLowerCase();
  return (
    name === 'typeerror' && msg.includes('fetch') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('err_network') ||
    msg.includes('fetch_timeout')
  );
}

export function shouldSkipNetworkRequest(scope = 'global'): boolean {
  ensureOnlineResetListener();
  if (isAppOffline()) return true;
  const now = Date.now();
  const globalUntil = globalCooldownUntilByScope.get('global') || 0;
  if (now < globalUntil) return true;
  if (scope !== 'global') {
    const scopeUntil = globalCooldownUntilByScope.get(scope) || 0;
    if (now < scopeUntil) return true;
  }
  return false;
}

/**
 * Records a network failure (or offline condition) for a cooldown window.
 * Returns true ONLY for the first failure in the diagnostic window so callers can log cleanly once.
 */
export function markNetworkFailure(
  err: unknown,
  scope = 'global',
  cooldownMs = DEFAULT_NETWORK_COOLDOWN_MS
): boolean {
  ensureOnlineResetListener();
  if (!isAppOffline() && !isNetworkError(err)) {
    return false;
  }
  const now = Date.now();
  const until = now + Math.max(4000, cooldownMs);
  globalCooldownUntilByScope.set('global', Math.max(globalCooldownUntilByScope.get('global') || 0, until));
  if (scope !== 'global') {
    globalCooldownUntilByScope.set(scope, Math.max(globalCooldownUntilByScope.get(scope) || 0, until));
  }

  const logKey = `net::${scope}`;
  const lastLogAt = lastDiagnosticLogAtByKey.get(logKey) || 0;
  if (now - lastLogAt >= NETWORK_DIAGNOSTIC_COOLDOWN_MS) {
    lastDiagnosticLogAtByKey.set(logKey, now);
    return true;
  }
  return false;
}

export function markNetworkSuccess(scope = 'global'): void {
  globalCooldownUntilByScope.delete('global');
  if (scope !== 'global') {
    globalCooldownUntilByScope.delete(scope);
  }
}

export function isTableUnsupported(table: string): boolean {
  return unsupportedTables.has(String(table).trim().toLowerCase());
}

export function isColumnUnsupported(table: string, column: string): boolean {
  const t = String(table).trim().toLowerCase();
  const c = String(column).trim().toLowerCase();
  return unsupportedColumns.has(`${t}::${c}`);
}

export function markColumnUnsupported(table: string, column: string): void {
  const t = String(table).trim().toLowerCase();
  const c = String(column).trim().toLowerCase();
  if (t && c) {
    unsupportedColumns.add(`${t}::${c}`);
  }
}

export function markTableUnsupported(table: string): void {
  const t = String(table).trim().toLowerCase();
  if (t) {
    unsupportedTables.add(t);
  }
}

export function extractMissingColumnFromError(error: any): string | null {
  const msg = String(error?.message || error?.details || error?.hint || '');
  if (!msg) return null;

  const m1 = msg.match(/Could not find the ['"]([a-zA-Z0-9_]+)['"] column/i);
  if (m1?.[1]) return m1[1];

  const m2 = msg.match(/column\s+["']?([a-zA-Z0-9_]+)["']?\s+of\s+relation/i);
  if (m2?.[1]) return m2[1];

  const m3 = msg.match(/column\s+["']?([a-zA-Z0-9_.]+)["']?\s+does not exist/i);
  if (m3?.[1]) {
    const parts = m3[1].split('.');
    return parts[parts.length - 1] || null;
  }
  return null;
}

export function isSchemaMissingError(error: any): boolean {
  if (!error) return false;
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    code === '42P01' ||
    (msg.includes('column') && msg.includes('does not exist')) ||
    msg.includes('could not find the') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

/**
 * Caches missing table or column errors so the app never sends the same invalid HTTP 400 query repeatedly.
 * Returns the detected missing column name (if any).
 */
export function recordSupabaseSchemaError(
  table: string,
  error: any,
  attemptedColumn?: string
): string | null {
  if (!error) return null;
  const cleanTable = String(table).trim().toLowerCase();
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();

  if (code === 'PGRST205' || code === '42P01' || (msg.includes('relation') && msg.includes('does not exist'))) {
    markTableUnsupported(cleanTable);
    return null;
  }

  if (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes('column') && msg.includes('does not exist')) ||
    msg.includes('could not find the')
  ) {
    const detectedCol = extractMissingColumnFromError(error) || attemptedColumn || null;
    if (detectedCol) {
      markColumnUnsupported(cleanTable, detectedCol);
    }
    return detectedCol;
  }

  return null;
}

/**
 * Filters out keys from an insert/update payload that are already known to be missing from `table`.
 */
export function stripKnownUnsupportedColumns(
  table: string,
  payload: Record<string, any>
): Record<string, any> {
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (!isColumnUnsupported(table, key)) {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Executes an `.update(payload).eq(matchCol, matchVal)` safely:
 * - Skips when offline / in network cooldown / unsupported table or match column
 * - Strips known-missing columns up front
 * - If Supabase responds with 42703 / PGRST204, caches the missing column and retries cleanly
 */
export async function safeResilientUpdate(
  client: any,
  table: string,
  payload: Record<string, any>,
  matchCol: string,
  matchVal: string,
  scope = 'profile_sync'
): Promise<{ ok: boolean; error?: any }> {
  if (!client || !matchVal) return { ok: false };
  if (isTableUnsupported(table) || isColumnUnsupported(table, matchCol)) {
    return { ok: false };
  }
  if (shouldSkipNetworkRequest(scope)) {
    return { ok: false };
  }

  let mutable = stripKnownUnsupportedColumns(table, payload);
  if (Object.keys(mutable).length === 0) {
    return { ok: true };
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const { error } = await client
        .from(table)
        .update(mutable)
        .eq(matchCol, matchVal);

      if (!error) {
        markNetworkSuccess(scope);
        return { ok: true };
      }

      if (isNetworkError(error)) {
        markNetworkFailure(error, scope);
        return { ok: false, error };
      }

      if (isSchemaMissingError(error)) {
        const missingCol = recordSupabaseSchemaError(table, error);
        if (isTableUnsupported(table) || missingCol === matchCol) {
          return { ok: false, error };
        }
        if (missingCol && missingCol in mutable) {
          delete mutable[missingCol];
          if (Object.keys(mutable).length === 0) return { ok: true };
          continue;
        }
        return { ok: false, error };
      }

      return { ok: false, error };
    } catch (err) {
      markNetworkFailure(err, scope);
      return { ok: false, error: err };
    }
  }

  return { ok: false };
}

/**
 * Debounces non-critical profile/presence background syncs by key so state ticks never fire burst PATCHes.
 */
export function runDebouncedSync(
  key: string,
  fn: () => Promise<unknown> | unknown,
  delayMs = 1500
): void {
  if (typeof window === 'undefined') return;
  const existing = pendingDebounceTimers.get(key);
  if (existing !== undefined) {
    window.clearTimeout(existing);
  }
  const timer = window.setTimeout(() => {
    pendingDebounceTimers.delete(key);
    if (!shouldSkipNetworkRequest('profile_sync')) {
      void fn();
    }
  }, delayMs);
  pendingDebounceTimers.set(key, timer);
}
