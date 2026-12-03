import React, { createContext, useContext } from 'react';
import { supabase } from '../lib/supabase';
import { useEva } from './EvaContext';
import { logAppOperationError } from '../lib/devQaSandbox';

export interface AuthContextType {
  user: any | null;
  session: any | null;
  authInitializing: boolean;
  isLoading: boolean;
  isAuthLoading: boolean;
  isLoggingOut: boolean;
  isInitialized: boolean;
  isProfileLoaded: boolean;
  refreshUserProfile: () => Promise<any>;
  login: (handleOrEmail: string) => boolean;
  logout: () => Promise<void>;
  handleGoogleLogin: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * Thin facade delegating to EvaContext's single source of truth for Supabase auth.
 * Zero duplicate getSession() or onAuthStateChange() listeners.
 */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentUser,
    authInitializing,
    isLoading,
    isAuthLoading,
    isLoggingOut,
    isProfileLoaded,
    refreshUserProfile,
    login,
    logout,
    session,
  } = useEva();

  const handleGoogleLogin = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo:
          typeof window !== 'undefined' &&
          new URLSearchParams(window.location.search).get('devlab') === '1'
            ? `${window.location.origin}${window.location.pathname}?devlab=1`
            : window.location.origin,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) {
      console.error('Google Auth Error:', error.message);
      logAppOperationError('Auth: Google OAuth', error, {
        category: 'network',
        source: 'AUTH',
      });
    }
  };

  const isInitialized = !authInitializing;

  return (
    <AuthContext.Provider
      value={{
        user: currentUser,
        session,
        authInitializing,
        isLoading: authInitializing || isLoading || isAuthLoading,
        isAuthLoading: authInitializing || isAuthLoading,
        isLoggingOut,
        isInitialized,
        isProfileLoaded,
        refreshUserProfile,
        login,
        logout,
        handleGoogleLogin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    const eva = useEva();
    return {
      user: eva.currentUser,
      session: eva.session || null,
      authInitializing: eva.authInitializing,
      isLoading: eva.authInitializing || eva.isLoading || eva.isAuthLoading,
      isAuthLoading: eva.authInitializing || eva.isAuthLoading,
      isLoggingOut: eva.isLoggingOut,
      isInitialized: !eva.authInitializing,
      isProfileLoaded: eva.isProfileLoaded,
      refreshUserProfile: eva.refreshUserProfile,
      login: eva.login,
      logout: eva.logout,
      handleGoogleLogin: async () => {
        if (supabase) {
          const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
              redirectTo:
                typeof window !== 'undefined' &&
                new URLSearchParams(window.location.search).get('devlab') === '1'
                  ? `${window.location.origin}${window.location.pathname}?devlab=1`
                  : window.location.origin,
              queryParams: {
                prompt: 'select_account',
              },
            },
          });
          if (error) {
            console.error('Google Auth Error:', error.message);
            logAppOperationError('Auth: Google OAuth', error, {
              category: 'network',
              source: 'AUTH',
            });
          }
        }
      },
    };
  }
  return context;
};

export default AuthContext;
