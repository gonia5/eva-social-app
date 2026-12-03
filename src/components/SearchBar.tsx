import React, { useState, useEffect, useRef } from 'react';
import { Search, X, Loader2, User as UserIcon } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useEva } from '../context/EvaContext';
import { useEvaProfile } from '../context/EvaProfileContext';
import { UserAvatar } from './UserAvatar';
import { UsernameHandle } from './UsernameHandle';
import { OfficialEvaBadge } from './OfficialEvaBadge';
import { getAvatarOrDefault } from '../lib/normalize';
import {
  sanitizeSearchQuery,
  filterAndRankUsers,
  getUserDisplayName,
} from '../lib/usernameUtils';

interface SearchBarProps {
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  onSelectUser?: (user: any) => void;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  placeholder = 'بحث عن أعضاء بالاسم أو اسم المستخدم...',
  className = '',
  inputClassName = '',
  onSelectUser,
}) => {
  const { openUserProfile, users: contextUsers } = useEva();
  const { isOfficialEvaUser } = useEvaProfile();
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedTerm, setDebouncedTerm] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // 1. Real-Time 250ms Debounce on Search Input State
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedTerm(searchTerm);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  // 2. Smart Dual Search (Supabase OR username + full_name + local merge & priority ranking)
  useEffect(() => {
    const cleanSearch = sanitizeSearchQuery(debouncedTerm);
    if (!cleanSearch || cleanSearch.length < 1) {
      setResults([]);
      setIsLoading(false);
      setIsOpen(false);
      return;
    }

    let isMounted = true;
    setIsLoading(true);
    setIsOpen(true);

    const performSearch = async () => {
      try {
        const queryPattern = `%${cleanSearch}%`;
        const dualOrFilter = `username.ilike.${queryPattern},full_name.ilike.${queryPattern}`;

        const mergedById = new Map<string, any>();
        const mergeRows = (rows: any[] | null | undefined) => {
          if (!Array.isArray(rows)) return;
          for (const row of rows) {
            if (!row) continue;
            const idKey = String(row.id || row.username || '');
            if (!idKey) continue;
            const existing = mergedById.get(idKey);
            if (!existing) {
              mergedById.set(idKey, row);
            } else {
              mergedById.set(idKey, {
                ...existing,
                ...row,
                full_name: row.full_name || existing.full_name,
                name: row.name || existing.name,
                username: row.username || existing.username,
              });
            }
          }
        };

        if (supabase && cleanSearch.length >= 2) {
          // Primary dual-column query on profiles table
          const { data: profilesData, error: profilesError } = await supabase
            .from('profiles')
            .select('*')
            .or(dualOrFilter)
            .limit(20);

          if (profilesError) {
            // Graceful fallback if full_name column does not exist on profiles
            const { data: retryData } = await supabase
              .from('profiles')
              .select('*')
              .ilike('username', queryPattern)
              .limit(20);
            mergeRows(retryData);
          } else {
            mergeRows(profilesData);
          }

          // Secondary dual-column query on eva_users table
          const { data: evaUsersData, error: evaUsersError } = await supabase
            .from('eva_users')
            .select('*')
            .or(dualOrFilter)
            .limit(20);

          if (evaUsersError) {
            const { data: retryEvaData } = await supabase
              .from('eva_users')
              .select('*')
              .ilike('username', queryPattern)
              .limit(20);
            mergeRows(retryEvaData);
          } else {
            mergeRows(evaUsersData);
          }
        }

        // Merge with in-memory contextUsers for instant local responsiveness
        if (Array.isArray(contextUsers)) {
          mergeRows(contextUsers);
        }

        const ranked = filterAndRankUsers(Array.from(mergedById.values()), cleanSearch, 10);

        if (isMounted) {
          setResults(ranked);
        }
      } catch (err: any) {
        console.error('[SEARCH DIAGNOSTIC - CATCH ERROR]:', err?.message || err);
        if (isMounted) {
          const fallbackRanked = filterAndRankUsers(Array.isArray(contextUsers) ? contextUsers : [], cleanSearch, 10);
          setResults(fallbackRanked);
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    void performSearch();

    return () => {
      isMounted = false;
    };
  }, [debouncedTerm, contextUsers]);

  const handleUserClick = (user: any) => {
    setSearchTerm('');
    setDebouncedTerm('');
    setIsOpen(false);
    setResults([]);

    const targetId = typeof user === 'string' ? user.trim() : (user?.id ? String(user.id).trim() : '');

    if (onSelectUser) {
      onSelectUser(user);
    } else if (openUserProfile && targetId && targetId !== 'undefined' && targetId !== 'null') {
      openUserProfile(targetId);
    }
  };

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {/* Search Bar Input Container */}
      <div className="relative flex items-center w-full">
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onFocus={() => {
            if (results.length > 0 || sanitizeSearchQuery(searchTerm).length >= 1) {
              setIsOpen(true);
            }
          }}
          placeholder={placeholder}
          className={`w-full bg-[#F4F4F8] dark:bg-[#18181b] border border-zinc-200 dark:border-[#27272a] focus:border-purple-500 rounded-xl py-2 ps-10 pe-9 text-xs text-[#09090B] dark:text-white placeholder-zinc-500 dark:placeholder-[#71717a] focus:outline-none transition-all shadow-inner ${inputClassName}`}
        />

        {/* Search Icon or Loading Spinner */}
        <div className="absolute start-3 top-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none">
          {isLoading ? (
            <Loader2 className="w-4 h-4 text-purple-600 dark:text-purple-400 animate-spin" />
          ) : (
            <Search className="w-4 h-4 text-zinc-500 dark:text-[#71717a]" />
          )}
        </div>

        {/* Clear Search Input Button */}
        {searchTerm && (
          <button
            type="button"
            onClick={() => {
              setSearchTerm('');
              setDebouncedTerm('');
              setResults([]);
              setIsOpen(false);
            }}
            className="absolute end-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-zinc-500 dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white transition-colors cursor-pointer"
            title="مسح البحث"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* 3. Search Results Dropdown UI */}
      {isOpen && sanitizeSearchQuery(debouncedTerm).length >= 1 && (
        <div className="absolute top-full right-0 w-full min-w-[250px] bg-white dark:bg-[#0B0D13] border border-zinc-200 dark:border-gray-800 rounded-xl shadow-xl dark:shadow-2xl z-50 mt-2 p-2 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          {isLoading ? (
            <div className="p-4 text-center text-xs text-zinc-500 dark:text-zinc-400 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-purple-600 dark:text-purple-400" />
              <span>جاري البحث في الأعضاء...</span>
            </div>
          ) : results.length === 0 ? (
            /* Edge Case: No users found */
            <div className="p-4 text-center text-xs text-zinc-500 dark:text-zinc-400 flex flex-col items-center justify-center gap-1">
              <UserIcon className="w-5 h-5 text-zinc-400 dark:text-zinc-600 mb-1" />
              <span className="font-semibold text-[#09090B] dark:text-zinc-200">لا يوجد مستخدم بهذا الاسم</span>
              <span className="text-[10px] text-zinc-500">تأكد من كتابة الاسم أو اسم المستخدم بشكل صحيح</span>
            </div>
          ) : (
            /* User Rows List (Instagram Search Style: Bold @username on top, Display Name underneath) */
            <div className="flex flex-col gap-0.5 max-h-72 overflow-y-auto divide-y divide-zinc-200/70 dark:divide-zinc-900/60">
              {results.map((user) => {
                const displayName = getUserDisplayName(user, 'مستخدم');
                const avatar = getAvatarOrDefault(
                  user.avatar || user.avatar_url || user.avatarUrl
                );
                const isOfficial = isOfficialEvaUser(user.id, user.email);

                return (
                  <div
                    key={user.id}
                    onClick={() => handleUserClick(user)}
                    className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-[#F4F4F8] dark:hover:bg-zinc-800/70 active:bg-zinc-200/70 dark:active:bg-zinc-800 transition-colors cursor-pointer select-none"
                  >
                    {/* User Circular Avatar */}
                    <UserAvatar
                      name={displayName}
                      avatarUrl={avatar}
                      size="sm"
                      level={user.level || 1}
                      clickable={false}
                    />

                    {/* User Details: @username first, subtle Display Name underneath */}
                    <div className="flex flex-col min-w-0 flex-1 dir-rtl text-right">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <UsernameHandle
                          value={user}
                          variant="primary"
                          className="truncate max-w-[200px]"
                        />
                        {isOfficial ? (
                          <OfficialEvaBadge size="xs" />
                        ) : (user.is_verified || user.isVerified) ? (
                          <span className="text-blue-500 dark:text-blue-400 text-[10px] font-bold shrink-0">✓</span>
                        ) : null}
                      </div>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5 leading-tight">
                        {displayName}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SearchBar;
