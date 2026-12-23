"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase/client";

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  authError: string | null;
  standaloneUrl: string | null;
  signInWithGoogle: () => Promise<User | null>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const POPUP_FALLBACK_CODES = new Set([
  "auth/popup-blocked",
  "auth/popup-closed-by-user",
  "auth/cancelled-popup-request",
  "auth/unauthorized-domain",
]);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [standaloneUrl, setStandaloneUrl] = useState<string | null>(null);

  useEffect(() => {
    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    setAuthError(null);
    setStandaloneUrl(null);

    const url = new URL(window.location.href);
    if (url.hostname === "127.0.0.1") {
      url.hostname = "localhost";
      window.location.replace(url.toString());
      return null;
    }

    const inIframe = window.self !== window.top;
    if (inIframe) {
      setStandaloneUrl(url.toString());
      setAuthError(
        "Popup masuk Google tidak didukung di pratinjau tertanam. Buka di tab browser baru untuk masuk."
      );
      return null;
    }

    try {
      const auth = getFirebaseAuth();
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      return result.user;
    } catch (err) {
      const code = (err as { code?: string })?.code || "";
      if (POPUP_FALLBACK_CODES.has(code)) {
        setStandaloneUrl(url.toString());
        setAuthError(
          code === "auth/unauthorized-domain"
            ? "Domain sedang dipropagasi (tunggu hingga 60 detik lalu muat ulang) atau buka di tab browser baru."
            : "Popup masuk diblokir atau ditutup. Coba lagi atau buka di tab browser baru."
        );
      } else {
        setAuthError("Gagal masuk dengan Google. Silakan coba lagi.");
      }
      return null;
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    setStandaloneUrl(null);
    await firebaseSignOut(getFirebaseAuth());
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setStandaloneUrl(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        authError,
        standaloneUrl,
        signInWithGoogle,
        signOut,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
