"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import type { UserProfile } from "@/lib/user-profile";
import {
  buildLocalSessionFromProfile,
  loadVerifiedSessionProfile,
  performSignOut,
  saveVerifiedSessionProfile,
} from "@/lib/auth-service";

type CleanupCallback = () => void;

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  setSession: (nextUser: User, nextProfile: UserProfile) => void;
  registerCleanup: (fn: CleanupCallback) => () => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  loading: true,
  authError: null,
  clearAuthError: () => {},
  setSession: () => {},
  registerCleanup: () => () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const cleanupCallbacksRef = useRef<Set<CleanupCallback>>(new Set());

  const registerCleanup = useCallback((fn: CleanupCallback) => {
    cleanupCallbacksRef.current.add(fn);
    return () => {
      cleanupCallbacksRef.current.delete(fn);
    };
  }, []);

  const runAllCleanups = useCallback(() => {
    cleanupCallbacksRef.current.forEach((fn) => {
      try {
        fn();
      } catch {
        // Ignore cleanup errors
      }
    });
    cleanupCallbacksRef.current.clear();
  }, []);

  const setSession = useCallback((nextUser: User, nextProfile: UserProfile) => {
    saveVerifiedSessionProfile(nextProfile);
    setUser(nextUser);
    setProfile(nextProfile);
    setAuthError(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
      const cached = loadVerifiedSessionProfile();

      if (!firebaseUser) {
        if (cached) {
          const localSession = buildLocalSessionFromProfile(cached);
          setUser(localSession.user);
          setProfile(localSession.profile);
        } else {
          setUser(null);
          setProfile(null);
        }
        setLoading(false);
        return;
      }

      setUser(firebaseUser);
      if (cached && cached.active) {
        setProfile(cached);
      }
      setLoading(false);
    });

    return () => unsubscribeAuth();
  }, []);

  const logout = useCallback(async () => {
    runAllCleanups();
    await performSignOut();
    setUser(null);
    setProfile(null);
    setAuthError(null);
    router.replace("/login");
  }, [router, runAllCleanups]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        authError,
        clearAuthError,
        setSession,
        registerCleanup,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
