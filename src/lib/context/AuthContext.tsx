"use client";

import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from "react";
import { installAuthFetchInterceptor, refreshSessionTokens, AUTH_TOKEN_REFRESHED_EVENT } from "@/lib/authFetchInterceptor";
import { detachDevicePushSubscription } from "@/lib/pushClient";
import { clearSavedAccounts, reconcileViewAccount } from "@/lib/viewAccount";

interface User {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  email?: string;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  accessToken: string | null;
  login: (userId: number, username: string, displayName: string, token?: string) => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  updateUser: (updates: Partial<User>) => void;
  refreshUser: () => Promise<void>;
  refreshAccessToken: () => Promise<string | null>;
  getAuthHeaders: () => Record<string, string>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// トークンの有効期限をチェック（JWTのペイロードから）
function isTokenExpired(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    const exp = payload.exp * 1000; // ミリ秒に変換
    return Date.now() >= exp - 60000; // 1分前に期限切れとみなす
  } catch {
    return true;
  }
}

// CacheStorage はオリジン単位でユーザーと無関係に共有される。
// ログアウト後に前ユーザーのページや API 応答が残らないよう削除する。
async function clearClientCaches(): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) return;
  try {
    const names = await caches.keys();
    await Promise.all(names.map((name) => caches.delete(name)));
  } catch {
    // キャッシュ削除の失敗でログアウトを止めない
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  // 期限切れ accessToken で 401 になった画面が空のまま残る問題を、fetch 側で
  // 「1回だけ refresh して再試行」させる。ここでそのラッパを導入し、
  // リフレッシュ結果を accessToken state に反映する。
  useEffect(() => {
    installAuthFetchInterceptor();
    const handleRefreshed = (event: Event) => {
      const token = (event as CustomEvent<string>).detail;
      if (token) setAccessToken(token);
    };
    window.addEventListener(AUTH_TOKEN_REFRESHED_EVENT, handleRefreshed);
    return () => window.removeEventListener(AUTH_TOKEN_REFRESHED_EVENT, handleRefreshed);
  }, []);

  const refreshAccessToken = useCallback(async (): Promise<string | null> => {
    // リフレッシュは authFetchInterceptor の単一フライト実装に集約する。
    // 別経路で同時に POST /api/auth/refresh すると、サーバ側のローテーションが
    // 先着1本だけを成功させるため、後発の401で誤ログアウトしていた。
    const result = await refreshSessionTokens();

    if (result.ok && result.accessToken) {
      setAccessToken(result.accessToken);
      return result.accessToken;
    }

    if (result.status === 401) {
      // 閲覧ログイン（musetter_view Cookie）が有効なら、通常セッションの
      // refresh 401 でログアウト扱いにしない。閲覧ログインには
      // accessToken/refreshToken が無いため、ここで消すと毎回
      // 「ログインしたのにログアウトされる」状態になる。
      const viewAccount = await reconcileViewAccount().catch(() => undefined);
      if (viewAccount) {
        setAccessToken(null);
        setUser({
          id: parseInt(viewAccount.userId),
          username: viewAccount.username,
          displayName: viewAccount.displayName,
          avatarUrl: null,
        });
        return null;
      }
      // セッションはもう復活できない（期限切れ・失効済み）。
      // localStorage のユーザー情報だけが残ると「ログイン済みに見えるのに認証APIは全部401」という
      // 無言の壊れ方をするので、ここで確実にログアウト状態へ戻す。
      // （ネットワーク断など 401 以外は、一時的な失敗と区別してログアウトしない）
      setAccessToken(null);
      setUser(null);
      await clearClientCaches();
      localStorage.removeItem("accessToken");
      localStorage.removeItem("userId");
      localStorage.removeItem("username");
      localStorage.removeItem("displayName");
      localStorage.removeItem("avatarUrl");
      console.log("Session expired (401). Signed out locally.");
      return null;
    }

    // 401以外（5xx・ネットワーク等）は一時的な失敗として扱い、ログイン状態は維持する
    setAccessToken(null);
    localStorage.removeItem("accessToken");
    console.log("Token refresh failed transiently, keeping user session");
    return null;
  }, []);
  const refreshUser = useCallback(async () => {
    const userId = localStorage.getItem("userId");
    const storedToken = localStorage.getItem("accessToken");
    
    if (!userId) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    // まずlocalStorageのデータで即座にユーザー状態を設定（UIブロックを防ぐ）
    const username = localStorage.getItem("username") || "";
    const displayName = localStorage.getItem("displayName") || username;
    const avatarUrl = localStorage.getItem("avatarUrl");
    if (username) {
      setUser({
        id: parseInt(userId),
        username,
        displayName,
        avatarUrl: avatarUrl || null,
      });
    }
    setIsLoading(false);

    // 閲覧ログイン表示はサーバーセッションを正とする。
    // 削除済み・存在しないアカウントが localStorage に残っていても消える。
    reconcileViewAccount().then((account) => {
      if (account === null && !localStorage.getItem("accessToken")) {
        setUser(null);
        setAccessToken(null);
      } else if (account && account.userId !== userId) {
        setUser({ id: parseInt(account.userId), username: account.username, displayName: account.displayName, avatarUrl: null });
      }
    }).catch(() => {});

    // トークンがあれば設定、なければリフレッシュを試みる（バックグラウンド）
    // CSRFトークンがない場合もリフレッシュを試みる
    const csrfToken = document.cookie
      .split("; ")
      .find((row) => row.startsWith("csrfToken="))
      ?.split("=")[1];
    
    if (storedToken && !isTokenExpired(storedToken) && csrfToken) {
      setAccessToken(storedToken);
    } else if (storedToken || csrfToken) {
      // 通常ログインの痕跡がある場合だけリフレッシュを試みる。
      // 閲覧ログイン（accessToken/csrfTokenなし）で呼ぶと必ず401になり、
      // 401処理がlocalStorageを消してログアウト状態に戻していた。
      refreshAccessToken().catch(() => {});
    }

    // バックグラウンドでAPIから最新情報を取得（遅延実行でメインスレッドをブロックしない）
    setTimeout(async () => {
      try {
        const res = await fetch(`/api/users/${userId}`);
        if (res.ok) {
          const data = await res.json();
          setUser({
            id: data.id,
            username: data.username,
            displayName: data.display_name,
            avatarUrl: data.avatar_url,
            email: data.email,
          });
          // localStorageも更新（プロフィールリンクで使用）
          localStorage.setItem("username", data.username);
          localStorage.setItem("displayName", data.display_name || data.username);
          if (data.avatar_url) {
            localStorage.setItem("avatarUrl", data.avatar_url);
            sessionStorage.setItem("user_avatar", data.avatar_url);
          }
        } else if (res.status === 404) {
          // ユーザーが見つからない場合のみログアウト
          localStorage.removeItem("userId");
          localStorage.removeItem("username");
          localStorage.removeItem("displayName");
          localStorage.removeItem("accessToken");
          clearSavedAccounts();
          setUser(null);
          setAccessToken(null);
        }
      } catch {
        // ネットワークエラー時はlocalStorageのデータで継続（既に設定済み）
      }
    }, 100);
  }, [refreshAccessToken]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // トークンの自動リフレッシュ（14分ごと）
  useEffect(() => {
    if (!accessToken) return;

    const interval = setInterval(async () => {
      if (accessToken && isTokenExpired(accessToken)) {
        await refreshAccessToken();
      }
    }, 14 * 60 * 1000); // 14分

    return () => clearInterval(interval);
  }, [accessToken, refreshAccessToken]);

  const login = useCallback((userId: number, username: string, displayName: string, token?: string) => {
    localStorage.setItem("userId", userId.toString());
    localStorage.setItem("username", username);
    localStorage.setItem("displayName", displayName);
    if (token) {
      localStorage.setItem("accessToken", token);
      setAccessToken(token);
    }
    setUser({ id: userId, username, displayName, avatarUrl: null });
    
    clearSavedAccounts();
    
    // CSRFトークンがない場合はリフレッシュを試みる（Cookieを設定するため）
    const csrfToken = document.cookie
      .split("; ")
      .find((row) => row.startsWith("csrfToken="))
      ?.split("=")[1];
    if (!csrfToken) {
      refreshAccessToken().catch(() => {});
    }
    
    refreshUser();
  }, [refreshUser, refreshAccessToken]);

  // CSRF ヘッダを Cookie から組み立てる（ログアウトは verifyCSRFToken 必須のため）
  const buildLogoutHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};
    const token = localStorage.getItem("accessToken");
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const csrfToken = document.cookie
      .split("; ")
      .find((row) => row.startsWith("csrfToken="))
      ?.split("=")[1];
    if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
    return headers;
  }, []);

  const logout = useCallback(async () => {
    // 共有端末で前ユーザー宛の通知が届き続けないよう、先に購読行を外す
    await detachDevicePushSubscription();
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        headers: buildLogoutHeaders(),
      });
    } catch {
      // エラーでもローカルはクリア
    }
    await clearClientCaches();
    localStorage.removeItem("userId");
    localStorage.removeItem("username");
    localStorage.removeItem("displayName");
    localStorage.removeItem("accessToken");
    clearSavedAccounts();
    setUser(null);
    setAccessToken(null);
  }, [buildLogoutHeaders]);

  const logoutAll = useCallback(async () => {
    await detachDevicePushSubscription();
    try {
      await fetch("/api/auth/logout", {
        method: "DELETE",
        credentials: "include",
        headers: buildLogoutHeaders(),
      });
    } catch {
      // エラーでもローカルはクリア
    }
    await clearClientCaches();
    localStorage.removeItem("userId");
    localStorage.removeItem("username");
    localStorage.removeItem("displayName");
    localStorage.removeItem("accessToken");
    clearSavedAccounts();
    setUser(null);
    setAccessToken(null);
  }, [buildLogoutHeaders]);

  const updateUser = useCallback((updates: Partial<User>) => {
    setUser((prev) => (prev ? { ...prev, ...updates } : null));
  }, []);

  const getAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};
    
    // アクセストークンを設定
    const token = accessToken || localStorage.getItem("accessToken");
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    
    // CSRFトークンをCookieから取得
    const csrfToken = document.cookie
      .split("; ")
      .find((row) => row.startsWith("csrfToken="))
      ?.split("=")[1];
    if (csrfToken) {
      headers["X-CSRF-Token"] = csrfToken;
    }
    
    return headers;
  }, [accessToken]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        accessToken,
        login,
        logout,
        logoutAll,
        updateUser,
        refreshUser,
        refreshAccessToken,
        getAuthHeaders,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
