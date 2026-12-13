"use client";

import { useState, useMemo, useEffect } from "react";
import { ArrowLeft, Eye, EyeOff, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { checkPasswordStrength } from "@/lib/passwordStrength";

export default function PasswordPage() {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [revoked, setRevoked] = useState(0);
  const [isOAuthUser, setIsOAuthUser] = useState(false);
  const [hasPassword, setHasPassword] = useState(true);
  const [checkingStatus, setCheckingStatus] = useState(true);

  useEffect(() => {
    const checkUserStatus = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        setCheckingStatus(false);
        return;
      }
      try {
        const accessToken = localStorage.getItem("accessToken");
        const headers: Record<string, string> = {};
        if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
        
        const res = await fetch(`/api/users/${userId}/oauth-status`, { headers });
        if (res.ok) {
          const data = await res.json();
          setIsOAuthUser(data.isOAuthUser);
          setHasPassword(data.hasPassword !== false);
        }
      } catch {
        // エラー時はデフォルト（通常ユーザー）として扱う
      } finally {
        setCheckingStatus(false);
      }
    };
    checkUserStatus();
  }, []);

  const passwordStrength = useMemo(() => {
    return newPassword ? checkPasswordStrength(newPassword) : null;
  }, [newPassword]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (newPassword !== confirmPassword) {
      setError("新しいパスワードが一致しません");
      return;
    }

    if (newPassword.length < 8) {
      setError("パスワードは8文字以上にしてください");
      return;
    }

    const userId = localStorage.getItem("userId");
    if (!userId) {
      setError("ログインしてください");
      return;
    }

    setLoading(true);
    try {
      const accessToken = localStorage.getItem("accessToken");
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;

      const res = await fetch("/api/users/password", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          userId: parseInt(userId),
          currentPassword: isOAuthUser && !hasPassword ? undefined : currentPassword,
          newPassword,
          isSettingNewPassword: isOAuthUser && !hasPassword,
        }),
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        setRevoked(Number(data?.revokedSessions ?? 0));
        setSuccess(true);
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        const data = await res.json();
        setError(data.error || "パスワードの変更に失敗しました");
      }
    } catch {
      setError("パスワードの変更に失敗しました");
    } finally {
      setLoading(false);
    }
  };

  if (checkingStatus) {
    return (
      <div className="flex-1 border-r border-border max-w-[550px] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex-1 border-r border-border max-w-[550px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-6 px-4 py-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="rounded-full p-2 hover:bg-secondary transition-colors"
            aria-label="戻る"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h2 className="text-xl font-bold">
            {isOAuthUser && !hasPassword ? "パスワードを設定" : "パスワードを変更"}
          </h2>
        </div>
      </div>

      {isOAuthUser && !hasPassword && (
        <div className="p-4 bg-blue-500/10 border-b border-border">
          <p className="text-sm text-blue-600 dark:text-blue-400">
            ソーシャルログインで登録されたアカウントです。パスワードを設定すると、メールアドレスとパスワードでもログインできるようになります。
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="p-4 space-y-4">
        {error && (
          <div className="p-3 bg-destructive/10 text-destructive rounded-lg text-sm">
            {error}
          </div>
        )}
        {success && (
          <div className="p-3 bg-green-500/10 text-green-500 rounded-lg text-sm">
            パスワードを変更しました
            {revoked > 0 && (
              <span className="block mt-1">
                他の端末 {revoked} 台のセッションも失効させました
              </span>
            )}
          </div>
        )}

        {/* OAuthユーザーでパスワード未設定の場合は現在のパスワード入力を非表示 */}
        {!(isOAuthUser && !hasPassword) && (
          <div>
            <label htmlFor="current-password" className="block text-sm font-medium mb-2">現在のパスワード</label>
            <div className="relative">
              <input
                id="current-password"
                type={showCurrent ? "text" : "password"}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="現在のパスワードを入力"
                className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                required
              />
              <button
                type="button"
                onClick={() => setShowCurrent(!showCurrent)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                aria-label={showCurrent ? "パスワードを隠す" : "パスワードを表示"}
              >
                {showCurrent ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>
        )}

        <div>
          <label htmlFor="new-password" className="block text-sm font-medium mb-2">新しいパスワード</label>
          <div className="relative">
            <input
              id="new-password"
              type={showNew ? "text" : "password"}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="新しいパスワードを入力"
              className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              required
              minLength={8}
            />
            <button
              type="button"
              onClick={() => setShowNew(!showNew)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              aria-label={showNew ? "パスワードを隠す" : "パスワードを表示"}
            >
              {showNew ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>
          {/* パスワード強度インジケーター */}
          {passwordStrength && (
            <div className="mt-2">
              <div className="flex gap-1 mb-1">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-1 flex-1 rounded-full transition-colors"
                    style={{
                      backgroundColor: i <= passwordStrength.score ? passwordStrength.color : "#e5e7eb",
                    }}
                  />
                ))}
              </div>
              <p className="text-xs" style={{ color: passwordStrength.color }}>
                {passwordStrength.label}
              </p>
              {passwordStrength.suggestions.length > 0 && (
                <ul className="text-xs text-muted-foreground mt-1 space-y-0.5">
                  {passwordStrength.suggestions.map((s, i) => (
                    <li key={i}>• {s}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div>
          <label htmlFor="confirm-password" className="block text-sm font-medium mb-2">新しいパスワード（確認）</label>
          <div className="relative">
            <input
              id="confirm-password"
              type={showConfirm ? "text" : "password"}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="新しいパスワードを再入力"
              className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              required
            />
            <button
              type="button"
              onClick={() => setShowConfirm(!showConfirm)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              aria-label={showConfirm ? "パスワードを隠す" : "パスワードを表示"}
            >
              {showConfirm ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading || (!(isOAuthUser && !hasPassword) && !currentPassword) || !newPassword || !confirmPassword}
          className="w-full py-3 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 disabled:opacity-50"
        >
          {loading ? "処理中..." : (isOAuthUser && !hasPassword ? "パスワードを設定" : "パスワードを変更")}
        </button>
      </form>
    </div>
  );
}
