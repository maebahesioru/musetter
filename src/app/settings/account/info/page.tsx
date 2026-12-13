"use client";

import { useState, useEffect } from "react";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/context/AuthContext";
import { parseDbDate } from "@/lib/utils/date";
import { copyToClipboard } from "@/lib/clipboard";

export default function AccountInfoPage() {
  const router = useRouter();
  const { getAuthHeaders } = useAuth();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [verified, setVerified] = useState(false);
  const [isOAuthUser, setIsOAuthUser] = useState(false);
  const [checkingOAuth, setCheckingOAuth] = useState(true);
  const [userInfo, setUserInfo] = useState<{
    username: string;
    email: string;
    created_at: string;
    accountNumber?: string | null;
    oauth_provider?: string;
  } | null>(null);
  const [accountCopied, setAccountCopied] = useState(false);

  const copyAccountNumber = async () => {
    if (!userInfo?.accountNumber) return;
    const ok = await copyToClipboard(userInfo.accountNumber);
    setAccountCopied(ok);
    if (ok) setTimeout(() => setAccountCopied(false), 2000);
  };
  const [editingUsername, setEditingUsername] = useState(false);
  const [newUsername, setNewUsername] = useState("");
  const [usernameError, setUsernameError] = useState("");
  const [savingUsername, setSavingUsername] = useState(false);
  const [editingEmail, setEditingEmail] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailError, setEmailError] = useState("");
  const [emailNotice, setEmailNotice] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);
  // パスワード未設定（OAuth のみ）のアカウントでは現在パスワードを要求しない
  const [hasPassword, setHasPassword] = useState(true);

  // OAuthユーザーかどうかをチェック
  useEffect(() => {
    const checkOAuthStatus = async () => {
      try {
        const userId = localStorage.getItem("userId");
        if (!userId) {
          router.push("/i/flow/login");
          return;
        }

        const accessToken = localStorage.getItem("accessToken");
        const headers: Record<string, string> = {};
        if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;

        const res = await fetch(`/api/users/${userId}/oauth-status`, { headers });
        if (res.ok) {
          const data = await res.json();
          setIsOAuthUser(data.isOAuthUser);
          setHasPassword(Boolean(data.hasPassword));
          if (data.isOAuthUser && data.user) {
            // OAuthユーザーはパスワード確認なしで情報を表示
            setUserInfo(data.user);
            setNewUsername(data.user.username);
            setVerified(true);
          }
        }
      } catch {
        // エラー時は通常のパスワード確認フローへ
      } finally {
        setCheckingOAuth(false);
      }
    };
    checkOAuthStatus();
  }, [router]);

  const handleUsernameChange = async () => {
    if (newUsername.length < 1 || newUsername.length > 20) {
      setUsernameError("ユーザー名は1〜20文字で入力してください");
      return;
    }
    if (!/^[a-zA-Z0-9_]+$/.test(newUsername)) {
      setUsernameError("英数字とアンダースコアのみ使用できます");
      return;
    }
    
    setSavingUsername(true);
    setUsernameError("");
    
    try {
      const userId = localStorage.getItem("userId");
      
      // 認証ヘッダーを構築
      const accessToken = localStorage.getItem("accessToken");
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      
      const res = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ username: newUsername }),
      });
      
      if (res.ok) {
        const data = await res.json();
        setUserInfo({ ...userInfo!, username: data.user.username });
        localStorage.setItem("username", data.user.username);
        setEditingUsername(false);
      } else {
        const data = await res.json();
        setUsernameError(data.error || "変更に失敗しました");
      }
    } catch {
      setUsernameError("エラーが発生しました");
    } finally {
      setSavingUsername(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        router.push("/i/flow/login");
        return;
      }

      // 認証ヘッダーを構築
      const accessToken = localStorage.getItem("accessToken");
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;

      const res = await fetch("/api/auth/verify-password", {
        method: "POST",
        headers,
        body: JSON.stringify({ userId, password }),
      });

      if (res.ok) {
        const data = await res.json();
        setUserInfo(data.user);
        setNewUsername(data.user.username);
        setVerified(true);
      } else {
        const data = await res.json();
        setError(data.error || "パスワードが正しくありません");
      }
    } catch {
      setError("エラーが発生しました");
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSave = async () => {
    const trimmed = newEmail.trim();
    if (!trimmed) {
      setEmailError("メールアドレスを入力してください");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailError("メールアドレスの形式が正しくありません");
      return;
    }

    setSavingEmail(true);
    setEmailError("");
    setEmailNotice("");

    try {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        router.push("/i/flow/login");
        return;
      }

      const res = await fetch(`/api/users/${userId}/email`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ email: trimmed, password: emailPassword }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setUserInfo((prev) => (prev ? { ...prev, email: data.email ?? trimmed } : prev));
        setEditingEmail(false);
        setNewEmail("");
        setEmailPassword("");
        setEmailNotice(
          data.verificationSent
            ? "確認メールを送信しました。メール内のリンクから確認を完了してください。"
            : "メールアドレスを設定しました（確認メールは送信されませんでした）。"
        );
      } else {
        setEmailError(data.error || "メールアドレスの設定に失敗しました");
      }
    } catch {
      setEmailError("エラーが発生しました");
    } finally {
      setSavingEmail(false);
    }
  };

  return (
    <div className="flex-1 border-r border-border max-w-[550px]">
      {/* Header */}
      <div className="sticky top-0 bg-background/80 backdrop-blur z-10 flex items-center gap-6 px-4 py-3 border-b border-border">
        <Link
          href="/settings"
          className="rounded-full p-2 hover:bg-secondary/80 transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-xl font-bold">アカウント情報</h1>
      </div>

      {checkingOAuth ? (
        <div className="p-4 text-center text-muted-foreground">読み込み中...</div>
      ) : !verified ? (
        <div className="p-4">
          <h2 className="text-2xl font-bold mb-2">パスワードを確認</h2>
          <p className="text-muted-foreground mb-6">
            入手するにはパスワードを入力してください。
          </p>

          <form onSubmit={handleVerify}>
            <div className="relative mb-2">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="パスワード"
                className="w-full rounded-md border border-border bg-background px-4 py-4 text-base outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              />
            </div>

            {error && <p className="text-red-500 text-sm mb-4">{error}</p>}

            <Link
              href="/i/flow/reset-password"
              className="text-primary text-sm hover:underline"
            >
              パスワードをお忘れですか？
            </Link>

            <div className="flex justify-end mt-6">
              <button
                type="submit"
                disabled={!password || loading}
                className="rounded-full bg-[#1d9bf0] px-6 py-2.5 font-bold text-white hover:bg-[#1a8cd8] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {loading ? "確認中..." : "確認する"}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="flex flex-col">
          <div className="px-4 py-4 border-b border-border">
            <p className="text-sm text-muted-foreground mb-1">アカウント番号</p>
            {userInfo?.accountNumber ? (
              <>
                <div className="flex items-center justify-between gap-3">
                  <p className="font-mono text-lg tracking-[0.15em] select-all break-all">
                    {userInfo.accountNumber}
                  </p>
                  <button
                    onClick={copyAccountNumber}
                    className="shrink-0 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-secondary/60 transition-colors"
                  >
                    {accountCopied ? "コピー済み" : "コピー"}
                  </button>
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  この番号はログインIDです。パスワードと一緒に保管してください。
                </p>
              </>
            ) : (
              <p className="text-base text-muted-foreground">
                未発行（メールアドレスまたはユーザー名でログインできます）
              </p>
            )}
          </div>
          <div className="px-4 py-4 border-b border-border">
            <p className="text-sm text-muted-foreground mb-1">ユーザー名</p>
            {editingUsername ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">@</span>
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
                    maxLength={20}
                    className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-base outline-none focus:border-primary"
                    placeholder="新しいユーザー名"
                  />
                </div>
                <p className="text-xs text-muted-foreground">1〜20文字の英数字とアンダースコアのみ</p>
                {usernameError && <p className="text-xs text-red-500">{usernameError}</p>}
                <div className="flex gap-2 justify-end">
                  <button
                    onClick={() => { setEditingUsername(false); setNewUsername(userInfo?.username || ""); setUsernameError(""); }}
                    className="px-4 py-1.5 rounded-full border border-border hover:bg-secondary/50 text-sm"
                  >
                    キャンセル
                  </button>
                  <button
                    onClick={handleUsernameChange}
                    disabled={savingUsername || newUsername.length < 1}
                    className="px-4 py-1.5 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 text-sm"
                  >
                    {savingUsername ? "保存中..." : "保存"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <p className="text-base">@{userInfo?.username}</p>
                <button
                  onClick={() => setEditingUsername(true)}
                  className="text-primary text-sm hover:underline"
                >
                  変更
                </button>
              </div>
            )}
          </div>
          <div className="px-4 py-4 border-b border-border">
            <p className="text-sm text-muted-foreground mb-1">メールアドレス</p>
            {editingEmail ? (
              <div className="flex flex-col gap-2">
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  maxLength={254}
                  placeholder="you@example.com"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-base outline-none focus:border-primary"
                />
                {hasPassword && (
                  <input
                    type="password"
                    value={emailPassword}
                    onChange={(e) => setEmailPassword(e.target.value)}
                    placeholder="現在のパスワード（確認用）"
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-base outline-none focus:border-primary"
                  />
                )}
                <p className="text-xs text-muted-foreground">
                  設定したアドレスに確認メールを送ります。パスワード再設定に使えます。
                </p>
                {emailError && <p className="text-xs text-red-500">{emailError}</p>}
                <div className="flex gap-2 justify-end">
                  <button
                    onClick={() => {
                      setEditingEmail(false);
                      setNewEmail("");
                      setEmailPassword("");
                      setEmailError("");
                    }}
                    className="px-4 py-1.5 rounded-full border border-border hover:bg-secondary/50 text-sm"
                  >
                    キャンセル
                  </button>
                  <button
                    onClick={handleEmailSave}
                    disabled={savingEmail || !newEmail.trim()}
                    className="px-4 py-1.5 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 text-sm"
                  >
                    {savingEmail ? "保存中..." : "保存"}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-3">
                  {userInfo?.email ? (
                    <p className="text-base break-all">{userInfo.email}</p>
                  ) : (
                    <p className="text-base text-muted-foreground">
                      未設定（パスワード再設定を使う場合のみ必要です）
                    </p>
                  )}
                  <button
                    onClick={() => {
                      setEditingEmail(true);
                      setNewEmail(userInfo?.email ?? "");
                      setEmailPassword("");
                      setEmailError("");
                      setEmailNotice("");
                    }}
                    className="shrink-0 text-primary text-sm hover:underline"
                  >
                    {userInfo?.email ? "変更" : "設定"}
                  </button>
                </div>
                {emailNotice && (
                  <p className="text-xs text-primary mt-2">{emailNotice}</p>
                )}
              </>
            )}
          </div>
          <div className="px-4 py-4 border-b border-border">
            <p className="text-sm text-muted-foreground">アカウント作成日</p>
            <p className="text-base">
              {userInfo?.created_at
                ? parseDbDate(userInfo.created_at).toLocaleDateString("ja-JP")
                : "-"}
            </p>
          </div>
          {isOAuthUser && userInfo?.oauth_provider && (
            <div className="px-4 py-4 border-b border-border">
              <p className="text-sm text-muted-foreground">ログイン方法</p>
              <p className="text-base capitalize">{userInfo.oauth_provider}でログイン</p>
              <p className="text-xs text-muted-foreground mt-1">
                パスワードを設定するには、設定 &gt; セキュリティ &gt; パスワード変更から行えます
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
