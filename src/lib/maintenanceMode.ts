import type { SupabaseClient } from '@supabase/supabase-js';

export interface MaintenanceState {
  enabled: boolean;
  message: string;
}

const DEFAULT_MAINTENANCE_MESSAGE =
  'نعمل حالياً على تحسين وتحديث منصة вιѕнσ لتجربة أسرع وأفضل. سنعود خلال لحظات.';

const parseTruthyFlag = (val: unknown): boolean => {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val === 1;
  if (typeof val === 'string') {
    const clean = val.trim().toLowerCase();
    return clean === 'true' || clean === '1' || clean === 'on' || clean === 'enabled' || clean === 'active';
  }
  return false;
};

const extractMaintenanceFromRows = (rows: any[]): MaintenanceState => {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { enabled: false, message: DEFAULT_MAINTENANCE_MESSAGE };
  }

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;

    // Pattern A: Dedicated column (maintenance_mode / is_maintenance / maintenance_enabled)
    const directFlag =
      row.maintenance_mode ??
      row.is_maintenance ??
      row.maintenance_enabled ??
      row.under_maintenance;
    if (directFlag !== undefined && directFlag !== null) {
      const enabled = parseTruthyFlag(directFlag);
      const customMsg = String(
        row.maintenance_message || row.message || row.reason || ''
      ).trim();
      if (enabled) {
        return {
          enabled: true,
          message: customMsg || DEFAULT_MAINTENANCE_MESSAGE,
        };
      }
    }

    // Pattern B: Key-value control row (key/control_key/name = 'maintenance_mode')
    const keyName = String(row.key || row.control_key || row.setting_key || row.name || '')
      .trim()
      .toLowerCase();
    if (
      keyName === 'maintenance_mode' ||
      keyName === 'maintenance' ||
      keyName === 'app_maintenance'
    ) {
      const rawValue = row.value ?? row.enabled ?? row.is_active ?? row.active ?? row.status;
      const enabled =
        typeof rawValue === 'object' && rawValue !== null
          ? parseTruthyFlag((rawValue as any).enabled ?? (rawValue as any).active ?? (rawValue as any).maintenance_mode)
          : parseTruthyFlag(rawValue);
      if (enabled) {
        const customMsg = String(
          (typeof rawValue === 'object' && rawValue !== null ? (rawValue as any).message : '') ||
            row.maintenance_message ||
            row.message ||
            row.description ||
            ''
        ).trim();
        return {
          enabled: true,
          message: customMsg || DEFAULT_MAINTENANCE_MESSAGE,
        };
      }
    }
  }

  return { enabled: false, message: DEFAULT_MAINTENANCE_MESSAGE };
};

/**
 * Checks the `admin_controls` table for maintenance mode status.
 * Works for both Guests (anon role) and logged-in users.
 * Fails open gracefully if the table does not exist or RLS denies access.
 */
export async function fetchMaintenanceState(
  client: SupabaseClient | null
): Promise<MaintenanceState> {
  if (!client) {
    return { enabled: false, message: DEFAULT_MAINTENANCE_MESSAGE };
  }

  try {
    const { data, error } = await client
      .from('admin_controls')
      .select('*')
      .limit(20);

    if (error || !Array.isArray(data)) {
      return { enabled: false, message: DEFAULT_MAINTENANCE_MESSAGE };
    }

    return extractMaintenanceFromRows(data);
  } catch {
    return { enabled: false, message: DEFAULT_MAINTENANCE_MESSAGE };
  }
}

export function isStaffExemptFromMaintenance(user: any): boolean {
  if (!user) return false;
  const role = String(user.role || '').trim().toLowerCase();
  const handle = String(user.username || user.handle || '')
    .replace(/^@/, '')
    .trim()
    .toLowerCase();
  const email = String(user.email || '').trim().toLowerCase();
  return (
    role === 'founder' ||
    role === 'admin' ||
    role === 'super_admin' ||
    role === 'superadmin' ||
    role === 'owner' ||
    handle === 'bsh' ||
    email === 'bsh@eva.app'
  );
}
