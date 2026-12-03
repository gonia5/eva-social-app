import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getStoredConfig, getSupabaseClient as getLibSupabaseClient, supabase as libSupabase } from './lib/supabase';

// Re-export everything from lib/supabase so any import path works identically
export * from './lib/supabase';

const cfg = getStoredConfig();
export const supabase: SupabaseClient =
  libSupabase ||
  getLibSupabaseClient(cfg) ||
  createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: typeof window !== 'undefined' ? window.localStorage : undefined,
      storageKey: 'bisho-auth-session-v1',
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  });

export function getSupabaseClient(config?: any): SupabaseClient {
  return getLibSupabaseClient(config) || supabase;
}

export default supabase;
