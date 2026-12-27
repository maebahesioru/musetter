"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import type { GET as UserRoute } from "@/app/api/users/[id]/route";
import { authHeaders, getCsrfToken, json, type Payload } from "@/lib/apiAuth";
import {
  AUTH_TOKEN_REFRESHED_EVENT,
  installAuthFetchInterceptor,
  refreshSessionTokens,
} from "@/lib/authFetchInterceptor";
import { detached } from "@/lib/detached";
import { dig } from "@/lib/json";
import {
  clearClientCaches,
  clearSavedAccounts,
  reconcileViewAccount,
  type ViewAccount,
} from "@/lib/viewAccount";

type User = { id: number; username: string };
const AuthContext = createContext({
  user: null as User | null,
  isLoading: true,
  getAuthHeaders: (): Record<string, string> => authHeaders(),
});
export const useAuth = () => useContext(AuthContext);
const expired = (token: string) => {
  try {
    const exp = dig(JSON.parse(atob(token.split(".")[1] ?? "")), "exp");
    return !(typeof exp === "number" && Date.now() < exp * 1000 - 60000);
  } catch {
    return true;
  }
};
const drop = (keys: string) => keys.split(" ").forEach((k) => localStorage.removeItem(k));
const toUser = (a: ViewAccount) => ({ id: parseInt(a.userId), username: a.username });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null),
    [isLoading, setIsLoading] = useState(true),
    [token, setToken] = useState<string | null>(null);
  const refresh = async () => {
    const result = await refreshSessionTokens();
    if (result.token) return setToken(result.token);
    if (result.status === 401) {
      const account = await reconcileViewAccount();
      setToken(null);
      setUser(account ? toUser(account) : null);
      if (account) return;
      await clearClientCaches();
      drop("accessToken userId username displayName avatarUrl");
      console.log("Session expired (401). Signed out locally.");
      return;
    }
    setToken(null);
    drop("accessToken");
    console.log("Token refresh failed transiently, keeping user session");
  };
  useEffect(() => {
    installAuthFetchInterceptor();
    const refreshed = (e: Event) => {
      if (e instanceof CustomEvent && typeof e.detail === "string" && e.detail) setToken(e.detail);
    };
    window.addEventListener(AUTH_TOKEN_REFRESHED_EVENT, refreshed);
    return () => window.removeEventListener(AUTH_TOKEN_REFRESHED_EVENT, refreshed);
  }, []);
  useEffect(() => {
    const start = () => {
      const { userId, username, accessToken } = localStorage;
      setIsLoading(false);
      if (!userId) return;
      if (username) setUser({ id: parseInt(userId), username });
      void reconcileViewAccount().then((account) => {
        if (account === null && !localStorage.accessToken) {
          setUser(null);
          setToken(null);
        } else if (account && account.userId !== userId) setUser(toUser(account));
      });
      const csrf = getCsrfToken();
      if (accessToken && csrf && !expired(accessToken)) setToken(accessToken);
      else if (accessToken || csrf) void refresh();
      setTimeout(
        detached(async () => {
          try {
            const res = await fetch("/api/users/" + userId);
            if (res.ok) {
              const {
                id,
                username: name,
                display_name,
                avatar_url,
              } = await json<Payload<typeof UserRoute>>(res);
              setUser({ id, username: name });
              Object.assign(localStorage, { username: name, displayName: display_name || name });
              if (avatar_url) {
                localStorage.avatarUrl = avatar_url;
                sessionStorage.user_avatar = avatar_url;
              }
            } else if (res.status === 404) {
              drop("userId username displayName accessToken");
              clearSavedAccounts();
              setUser(null);
              setToken(null);
            }
          } catch {}
        }),
        100,
      );
    };
    start();
  }, []);
  useEffect(() => {
    if (!token) return;
    const interval = setInterval(
      () => {
        if (expired(token)) void refresh();
      },
      14 * 60 * 1000,
    );
    return () => clearInterval(interval);
  }, [token]);
  const getAuthHeaders = useCallback(() => authHeaders({}, token), [token]);
  return (
    <AuthContext.Provider value={{ user, isLoading, getAuthHeaders }}>
      {children}
    </AuthContext.Provider>
  );
}
