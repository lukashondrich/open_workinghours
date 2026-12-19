/**
 * AuthContext - Global authentication state management
 * Follows calendar-context.tsx pattern
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useReducer,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import type { AuthState, AuthAction, User } from './auth-types';
import { AuthStorage } from './AuthStorage';
import { PendingCodeStore } from '@/modules/auth/services/PendingCodeStore';
import { BiometricService } from './BiometricService';

interface AuthContextValue {
  state: AuthState;
  signIn: (user: User, token: string, expiresAt: Date) => Promise<void>;
  signOut: () => Promise<void>;
  unlock: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const initialAuthState: AuthState = {
  status: 'idle',
  user: null,
  token: null,
  expiresAt: null,
};

function authReducer(state: AuthState, action: AuthAction): AuthState {
  switch (action.type) {
    case 'SET_LOADING':
      return {
        ...state,
        status: 'loading',
      };

    case 'RESTORE_TOKEN':
      return {
        status: 'authenticated',
        user: action.payload.user,
        token: action.payload.token,
        expiresAt: action.payload.expiresAt,
      };

    case 'SIGN_IN':
      return {
        status: 'authenticated',
        user: action.payload.user,
        token: action.payload.token,
        expiresAt: action.payload.expiresAt,
      };

    case 'SIGN_OUT':
      return {
        status: 'unauthenticated',
        user: null,
        token: null,
        expiresAt: null,
      };

    case 'SET_LOCKED':
      return {
        status: 'locked',
        user: action.payload.user,
        token: action.payload.token,
        expiresAt: action.payload.expiresAt,
      };

    case 'UNLOCK':
      return {
        ...state,
        status: 'authenticated',
      };

    default:
      return state;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(authReducer, initialAuthState);
  const [isHydrated, setIsHydrated] = useState(false);
  const userSignedOut = useRef(false);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  // Restore auth state on app mount
  useEffect(() => {
    let isMounted = true;

    async function restoreAuth() {
      try {
        dispatch({ type: 'SET_LOADING' });
        const auth = await AuthStorage.restoreAuth();

        if (!isMounted) return;

        if (auth) {
          // Token exists and is valid - check if biometric unlock is enabled
          const biometricEnabled = await BiometricService.isEnabled();

          if (biometricEnabled) {
            // Biometric enabled - set status to 'locked' and show Lock Screen
            // The Lock Screen will handle the biometric prompt
            console.log('[AuthProvider] Biometric enabled, showing Lock Screen');
            dispatch({
              type: 'SET_LOCKED',
              payload: {
                user: auth.user,
                token: auth.token,
                expiresAt: auth.expiresAt,
              },
            });
          } else {
            // No biometric - just restore
            dispatch({
              type: 'RESTORE_TOKEN',
              payload: {
                user: auth.user,
                token: auth.token,
                expiresAt: auth.expiresAt,
              },
            });
          }
        } else {
          dispatch({ type: 'SIGN_OUT' });
        }
      } catch (error) {
        console.error('[AuthProvider] Failed to restore auth:', error);
        if (isMounted) {
          dispatch({ type: 'SIGN_OUT' });
        }
      } finally {
        if (isMounted) {
          setIsHydrated(true);
        }
      }
    }

    restoreAuth();

    return () => {
      isMounted = false;
    };
  }, []);

  // Re-check auth when app returns from background
  useEffect(() => {
    const subscription = AppState.addEventListener('change', async (nextState) => {
      if (
        appStateRef.current.match(/background/) &&
        nextState === 'active' &&
        state.status === 'unauthenticated' &&
        !userSignedOut.current
      ) {
        console.log('[AuthProvider] App foregrounded, re-attempting auth restore');
        const auth = await AuthStorage.restoreAuth();
        if (auth) {
          dispatch({
            type: 'RESTORE_TOKEN',
            payload: {
              user: auth.user,
              token: auth.token,
              expiresAt: auth.expiresAt,
            },
          });
        }
      }
      appStateRef.current = nextState;
    });

    return () => subscription.remove();
  }, [state.status]);

  // Stable identities: consumers put these in hook dependency arrays
  // (e.g. AppNavigator's runQueuedFinalization), so non-memoized versions
  // would re-fire those effects on every provider render.
  const signIn = useCallback(async (user: User, token: string, expiresAt: Date) => {
    try {
      await AuthStorage.saveAuth(token, user, expiresAt);
      await PendingCodeStore.clear(); // a half-finished email code step is obsolete once signed in
      userSignedOut.current = false;
      dispatch({
        type: 'SIGN_IN',
        payload: { user, token, expiresAt },
      });
    } catch (error) {
      console.error('[AuthProvider] Failed to sign in:', error);
      throw new Error('Failed to save authentication');
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      // "Lock" behavior: Keep token and biometric preference
      // On next app launch:
      // - If biometric enabled → prompt biometric → unlock
      // - If biometric NOT enabled → auto-restore session
      // This reduces friction while still providing security for biometric users
      userSignedOut.current = true;
      dispatch({ type: 'SIGN_OUT' });
    } catch (error) {
      console.error('[AuthProvider] Failed to sign out:', error);
      throw new Error('Failed to sign out');
    }
  }, []);

  const unlock = useCallback(() => {
    // Called from Lock Screen after successful biometric/passcode authentication
    // Transitions from 'locked' to 'authenticated'
    dispatch({ type: 'UNLOCK' });
  }, []);

  // Don't render children until auth state is restored
  if (!isHydrated) {
    return null; // Or a loading spinner
  }

  return (
    <AuthContext.Provider value={{ state, signIn, signOut, unlock }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
