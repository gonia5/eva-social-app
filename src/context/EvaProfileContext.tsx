import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { getSupabaseClient } from '../lib/supabase';
import { saveProfileToPublicProfiles } from '../lib/profileSync';
import { useEva } from './EvaContext';

export const EVA_OFFICIAL_EMAIL = 'run.egg@gmail.com';
export const DEFAULT_EVA_NAME = 'EVA AI';
export const DEFAULT_EVA_AVATAR = '/duck-shaker.png';
export const DEFAULT_EVA_BIO = 'المساعد الذكي الرسمي لتطبيق إيفا ✨';
export const EVA_OFFICIAL_PROFILE_EVENT = 'eva_official_profile_updated';

const EVA_PROFILE_CACHE_KEY = 'eva_official_profile_cache_v1';

export interface OfficialEvaProfileData {
  evaName: string;
  evaUsername: string;
  evaAvatar: string;
  evaBio: string;
  evaUserId: string | null;
  hasCustomEvaAvatar: boolean;
}

export interface EvaProfileContextValue extends OfficialEvaProfileData {
  isLoading: boolean;
  isOfficialEvaAccount: boolean;
  isOfficialEvaUser: (userId?: string | null, email?: string | null) => boolean;
  refreshEvaProfile: () => Promise<void>;
}

const DEFAULT_PROFILE_DATA: OfficialEvaProfileData = {
  evaName: DEFAULT_EVA_NAME,
  evaUsername: 'eva',
  evaAvatar: DEFAULT_EVA_AVATAR,
  evaBio: DEFAULT_EVA_BIO,
  evaUserId: null,
  hasCustomEvaAvatar: false,
};

export function isOfficialEvaEmail(email?: string | null): boolean {
  if (!email || typeof email !== 'string') return false;
  return email.trim().toLowerCase() === EVA_OFFICIAL_EMAIL.toLowerCase();
}

function cleanRemoteAvatar(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return '';
  if (trimmed.includes('ui-avatars.com')) return '';
  return trimmed;
}

function cleanDisplayName(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('user_')) return '';
  return trimmed;
}

function loadCachedProfile(): OfficialEvaProfileData {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return DEFAULT_PROFILE_DATA;
    }
    const raw = localStorage.getItem(EVA_PROFILE_CACHE_KEY);
    if (!raw) return DEFAULT_PROFILE_DATA;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PROFILE_DATA;
    const avatar = cleanRemoteAvatar(parsed.evaAvatar);
    return {
      evaName: cleanDisplayName(parsed.evaName) || DEFAULT_EVA_NAME,
      evaUsername: cleanDisplayName(parsed.evaUsername) || 'eva',
      evaAvatar: avatar || DEFAULT_EVA_AVATAR,
      evaBio: typeof parsed.evaBio === 'string' && parsed.evaBio.trim() ? parsed.evaBio.trim() : DEFAULT_EVA_BIO,
      evaUserId: typeof parsed.evaUserId === 'string' && parsed.evaUserId.trim() ? parsed.evaUserId.trim() : null,
      hasCustomEvaAvatar: Boolean(avatar && avatar !== DEFAULT_EVA_AVATAR),
    };
  } catch {
    return DEFAULT_PROFILE_DATA;
  }
}

function saveCachedProfile(data: OfficialEvaProfileData): void {
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      localStorage.setItem(EVA_PROFILE_CACHE_KEY, JSON.stringify(data));
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Safely upserts into `profiles` including `email` (and optional `bio`/`display_name`).
 * If the database schema doesn't yet have one of the extended columns (e.g. `email` or `bio`),
 * gracefully retries with the base `profiles` columns so writes never fail.
 */
export async function upsertProfileWithEmail(
  client: any,
  payload: {
    id: string;
    username?: string | null;
    display_name?: string | null;
    full_name?: string | null;
    email?: string | null;
    avatar_url?: string | null;
    bio?: string | null;
  }
): Promise<void> {
  if (!client || !payload?.id) return;

  try {
    await saveProfileToPublicProfiles(client, {
      id: String(payload.id),
      username: payload.username || undefined,
      full_name: payload.full_name || payload.display_name || undefined,
      email: payload.email ?? undefined,
      avatar_url: payload.avatar_url,
      bio: payload.bio ?? undefined,
    });
  } catch {
    // Never block app flow on secondary profile sync
  }
}

export function dispatchOfficialEvaProfileUpdate(partial: {
  id?: string | null;
  name?: string | null;
  username?: string | null;
  avatar?: string | null;
  bio?: string | null;
}): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(EVA_OFFICIAL_PROFILE_EVENT, { detail: partial }));
  } catch {
    // Ignore custom event dispatch errors
  }
}

function mergeRowsToOfficialProfile(
  profileRow: any | null,
  evaUserRow: any | null,
  previous?: OfficialEvaProfileData
): OfficialEvaProfileData {
  // Prefer the most recently updated row when both exist, falling back cleanly to non-empty fields
  const profileTime = profileRow?.updated_at ? Date.parse(profileRow.updated_at) || 0 : 0;
  const evaUserTime = evaUserRow?.updated_at ? Date.parse(evaUserRow.updated_at) || 0 : 0;
  const primary = evaUserTime >= profileTime ? evaUserRow : profileRow;
  const secondary = evaUserTime >= profileTime ? profileRow : evaUserRow;

  const resolvedId =
    String(primary?.id || secondary?.id || previous?.evaUserId || '').trim() || null;

  const resolvedName =
    cleanDisplayName(primary?.display_name) ||
    cleanDisplayName(primary?.full_name) ||
    cleanDisplayName(primary?.name) ||
    cleanDisplayName(primary?.username) ||
    cleanDisplayName(secondary?.display_name) ||
    cleanDisplayName(secondary?.full_name) ||
    cleanDisplayName(secondary?.name) ||
    cleanDisplayName(secondary?.username) ||
    DEFAULT_EVA_NAME;

  const resolvedUsername =
    cleanDisplayName(evaUserRow?.handle?.replace?.(/^@/, '')) ||
    cleanDisplayName(primary?.username) ||
    cleanDisplayName(secondary?.username) ||
    'eva';

  const resolvedAvatar =
    cleanRemoteAvatar(primary?.avatar_url) ||
    cleanRemoteAvatar(primary?.avatar) ||
    cleanRemoteAvatar(secondary?.avatar_url) ||
    cleanRemoteAvatar(secondary?.avatar) ||
    '';

  const resolvedBio =
    (typeof primary?.bio === 'string' && primary.bio.trim()) ||
    (typeof secondary?.bio === 'string' && secondary.bio.trim()) ||
    DEFAULT_EVA_BIO;

  return {
    evaName: resolvedName,
    evaUsername: resolvedUsername,
    evaAvatar: resolvedAvatar || DEFAULT_EVA_AVATAR,
    evaBio: resolvedBio,
    evaUserId: resolvedId,
    hasCustomEvaAvatar: Boolean(resolvedAvatar && resolvedAvatar !== DEFAULT_EVA_AVATAR),
  };
}

const EvaProfileContext = createContext<EvaProfileContextValue>({
  ...DEFAULT_PROFILE_DATA,
  isLoading: false,
  isOfficialEvaAccount: false,
  isOfficialEvaUser: () => false,
  refreshEvaProfile: async () => {},
});

export const EvaProfileProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, supabaseConfig } = useEva();
  const [profile, setProfile] = useState<OfficialEvaProfileData>(() => loadCachedProfile());
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const evaUserIdRef = useRef<string | null>(profile.evaUserId);

  useEffect(() => {
    evaUserIdRef.current = profile.evaUserId;
  }, [profile.evaUserId]);

  const applyProfileUpdate = useCallback((next: OfficialEvaProfileData) => {
    evaUserIdRef.current = next.evaUserId;
    setProfile(next);
    saveCachedProfile(next);
  }, []);

  const refreshEvaProfile = useCallback(async () => {
    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!client) {
      setIsLoading(false);
      return;
    }

    try {
      // Look up official EVA account by email on `eva_users` (`profiles` does not have an `email` column)
      const { data: evaUserByEmail, error: evaEmailError } = await client
        .from('eva_users')
        .select('*')
        .ilike('email', EVA_OFFICIAL_EMAIL)
        .maybeSingle();

      let evaUserRow = !evaEmailError ? evaUserByEmail : null;
      let profileRow: any = null;

      // Cross-hydrate `profiles` (and `eva_users` if cached ID exists) strictly by `id`
      const discoveredId = evaUserRow?.id || evaUserIdRef.current;
      if (discoveredId) {
        const [profById, evaById] = await Promise.allSettled([
          client.from('profiles').select('id, username, avatar_url').eq('id', String(discoveredId)).maybeSingle(),
          !evaUserRow
            ? client.from('eva_users').select('*').eq('id', String(discoveredId)).maybeSingle()
            : Promise.resolve({ data: evaUserRow, error: null }),
        ]);

        if (profById.status === 'fulfilled' && !profById.value.error && profById.value.data) {
          profileRow = profById.value.data;
        }
        if (!evaUserRow && evaById.status === 'fulfilled' && !evaById.value.error && evaById.value.data) {
          evaUserRow = evaById.value.data;
        }
      }

      if (profileRow || evaUserRow) {
        const merged = mergeRowsToOfficialProfile(profileRow, evaUserRow);
        applyProfileUpdate(merged);
      }
    } catch (err) {
      console.warn('Official EVA profile sync note:', err);
    } finally {
      setIsLoading(false);
    }
  }, [supabaseConfig, applyProfileUpdate]);

  // Initial fetch on mount and when Supabase config changes
  useEffect(() => {
    void refreshEvaProfile();
  }, [refreshEvaProfile]);

  // If the currently logged-in user IS the official EVA account (run.egg@gmail.com),
  // immediately reflect their live profile and guarantee email is synced in profiles
  useEffect(() => {
    if (!currentUser || !isOfficialEvaEmail(currentUser.email)) return;

    const liveAvatar = cleanRemoteAvatar(currentUser.avatar_url || currentUser.avatar);
    const liveName =
      cleanDisplayName((currentUser as any).name) ||
      cleanDisplayName((currentUser as any).display_name) ||
      cleanDisplayName(currentUser.username) ||
      DEFAULT_EVA_NAME;
    const liveUsername =
      cleanDisplayName(currentUser.handle?.replace(/^@/, '')) ||
      cleanDisplayName(currentUser.username) ||
      'eva';
    const liveBio =
      typeof currentUser.bio === 'string' && currentUser.bio.trim()
        ? currentUser.bio.trim()
        : DEFAULT_EVA_BIO;

    applyProfileUpdate({
      evaName: liveName,
      evaUsername: liveUsername,
      evaAvatar: liveAvatar || DEFAULT_EVA_AVATAR,
      evaBio: liveBio,
      evaUserId: String(currentUser.id),
      hasCustomEvaAvatar: Boolean(liveAvatar && liveAvatar !== DEFAULT_EVA_AVATAR),
    });

    // Passive observation only: never overwrite an existing `profiles` row on mount.
    // Explicit edits by the official EVA account are persisted directly by EditProfileModal / EditProfileScreen.
  }, [
    currentUser?.id,
    currentUser?.email,
    currentUser?.username,
    (currentUser as any)?.name,
    currentUser?.avatar,
    currentUser?.avatar_url,
    currentUser?.bio,
    supabaseConfig,
    applyProfileUpdate,
  ]);

  // Real-time subscription on BOTH `profiles` and `eva_users` so any change made
  // while logged in as run.egg@gmail.com reflects immediately for ALL users
  useEffect(() => {
    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!client) return;

    const handleRealtimeRow = (table: 'profiles' | 'eva_users', row: any) => {
      if (!row || typeof row !== 'object') return;
      const matchesEmail = isOfficialEvaEmail(row.email);
      const matchesId = Boolean(
        evaUserIdRef.current && row.id && String(row.id) === String(evaUserIdRef.current)
      );
      if (!matchesEmail && !matchesId) return;

      setProfile((prev) => {
        const merged =
          table === 'profiles'
            ? mergeRowsToOfficialProfile(row, null, prev)
            : mergeRowsToOfficialProfile(null, row, prev);

        // Preserve non-empty fields from prev if the partial realtime payload omitted them
        const nextAvatar =
          cleanRemoteAvatar(row.avatar_url) || cleanRemoteAvatar(row.avatar)
            ? merged.evaAvatar
            : row.avatar_url === null && row.avatar === null
            ? DEFAULT_EVA_AVATAR
            : prev.evaAvatar;

        const nextName =
          cleanDisplayName(row.display_name) ||
          cleanDisplayName(row.full_name) ||
          cleanDisplayName(row.name) ||
          cleanDisplayName(row.username) ||
          prev.evaName ||
          DEFAULT_EVA_NAME;

        const nextBio =
          typeof row.bio === 'string' && row.bio.trim()
            ? row.bio.trim()
            : prev.evaBio || DEFAULT_EVA_BIO;

        const nextProfile: OfficialEvaProfileData = {
          evaName: nextName,
          evaUsername: merged.evaUsername || prev.evaUsername,
          evaAvatar: nextAvatar || DEFAULT_EVA_AVATAR,
          evaBio: nextBio,
          evaUserId: merged.evaUserId || prev.evaUserId,
          hasCustomEvaAvatar: Boolean(nextAvatar && nextAvatar !== DEFAULT_EVA_AVATAR),
        };
        evaUserIdRef.current = nextProfile.evaUserId;
        saveCachedProfile(nextProfile);
        return nextProfile;
      });
    };

    const channel = client
      .channel('official_eva_profile_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles' },
        (payload: any) => {
          handleRealtimeRow('profiles', payload?.new);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'eva_users' },
        (payload: any) => {
          handleRealtimeRow('eva_users', payload?.new);
        }
      )
      .subscribe();

    return () => {
      try {
        void client.removeChannel(channel);
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [supabaseConfig]);

  // Same-device instant update listener (fires right after EditProfile / Avatar save)
  useEffect(() => {
    const onLocalUpdate = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail || typeof detail !== 'object') {
        void refreshEvaProfile();
        return;
      }
      setProfile((prev) => {
        const nextAvatar =
          detail.avatar !== undefined
            ? cleanRemoteAvatar(detail.avatar) || DEFAULT_EVA_AVATAR
            : prev.evaAvatar;
        const nextName =
          cleanDisplayName(detail.name) || cleanDisplayName(detail.username) || prev.evaName;
        const nextBio =
          typeof detail.bio === 'string' && detail.bio.trim() ? detail.bio.trim() : prev.evaBio;
        const nextId = detail.id ? String(detail.id) : prev.evaUserId;

        const updated: OfficialEvaProfileData = {
          evaName: nextName || DEFAULT_EVA_NAME,
          evaUsername: cleanDisplayName(detail.username) || prev.evaUsername,
          evaAvatar: nextAvatar,
          evaBio: nextBio || DEFAULT_EVA_BIO,
          evaUserId: nextId,
          hasCustomEvaAvatar: Boolean(nextAvatar && nextAvatar !== DEFAULT_EVA_AVATAR),
        };
        evaUserIdRef.current = updated.evaUserId;
        saveCachedProfile(updated);
        return updated;
      });
    };

    window.addEventListener(EVA_OFFICIAL_PROFILE_EVENT, onLocalUpdate);
    return () => window.removeEventListener(EVA_OFFICIAL_PROFILE_EVENT, onLocalUpdate);
  }, [refreshEvaProfile]);

  const isOfficialEvaAccount = isOfficialEvaEmail(currentUser?.email);

  const isOfficialEvaUser = useCallback(
    (userId?: string | null, email?: string | null): boolean => {
      if (isOfficialEvaEmail(email)) return true;
      if (
        userId &&
        profile.evaUserId &&
        String(userId).trim().toLowerCase() === String(profile.evaUserId).trim().toLowerCase()
      ) {
        return true;
      }
      return false;
    },
    [profile.evaUserId]
  );

  return (
    <EvaProfileContext.Provider
      value={{
        ...profile,
        isLoading,
        isOfficialEvaAccount,
        isOfficialEvaUser,
        refreshEvaProfile,
      }}
    >
      {children}
    </EvaProfileContext.Provider>
  );
};

export const useEvaProfile = (): EvaProfileContextValue => useContext(EvaProfileContext);
