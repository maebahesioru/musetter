"use client";

import { useState, useEffect } from "react";
import { ArrowLeft, Download, Key, Loader2 } from "lucide-react";
import Link from "next/link";
import { useToast } from "@/components/common/Toast";
import { authHeaders } from "@/lib/apiAuth";

type Issued = { key: string; fileName: string; file: string };

export default function LoginKeyPage() {
  const { success, error: showError } = useToast();
  const [loading, setLoading] = useState(true);
  const [issuing, setIssuing] = useState(false);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [profile, setProfile] = useState<{ username?: string; account_number?: string } | null>(null);
  const [password, setPassword] = useState("");

  useEffect(() => {
    const load = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        setLoading(false);
        return;
      }
      try {
        // 本人のアカウント番号は認証済みリクエストにのみ返るため、トークンを付けて取得する
        const res = await fetch(`/api/users/${userId}`, { headers: authHeaders() });
        if (res.ok) {
          const user = await res.json();
          setProfile({ username: user.username, account_number: user.account_number });
        }
      } catch {
        // 表示に失敗しても再発行は可能なので握りつぶす
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const getAuthHeaders = () => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const accessToken = localStorage.getItem("accessToken");
    const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
    if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
    if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
    return headers;
  };

  const issueKey = async () => {
    if (!password) {
      showError("パスフレーズを入力してください");
      return;
    }
    setIssuing(true);
    try {
      const res = await fetch("/api/auth/login-key", {
        method: "PUT",
        headers: getAuthHeaders(),
        credentials: "include",
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.data) {
        showError(data.error || "ログインキーの再発行に失敗しました");
        return;
      }
      setIssued(data.data as Issued);
      success("ログインキーを再発行しました");
    } catch {
      showError("ログインキーの再発行に失敗しました");
    } finally {
      setIssuing(false);
    }
  };

  const download = () => {
    if (!issued) return;
    const text =
      issued.file ||
      [
        "Sikotter ログインキー",
        "=====================",
        "",
        "このファイルをログイン画面にアップロードすると、パスフレーズを入力せずにログインできます。",
        "このファイルはパスフレーズと同じ扱いです。他人に渡したり、公開の場所に置いたりしないでください。",
        "",
        profile?.account_number ? `アカウント番号: ${profile.account_number}` : "",
        profile?.username ? `ユーザー名: @${profile.username}` : "",
        `ログインキー: ${issued.key}`,
        `発行日時: ${new Date().toISOString()}`,
        "有効期限: 発行から365日",
        "",
      ]
        .filter((line) => line !== "")
        .join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = issued.fileName || `sikotter-login-key-${profile?.username || "account"}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex-1 border-r border-border max-w-[550px] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex-1 border-r border-border max-w-[600px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-4 px-4 py-3">
          <Link href="/settings/security" className="md:hidden p-1 rounded-full hover:bg-secondary/50">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h2 className="text-xl font-bold">ログインキー</h2>
        </div>
        <p className="px-4 pb-3 text-sm text-muted-foreground">
          ログインキーのファイルをアップロードするだけでログインできます。パスフレーズを忘れたときの控えとしても使えます。
        </p>
      </div>

      <div className="px-4 py-4 space-y-4 border-b border-border">
        <div className="rounded-xl border border-border bg-secondary/30 p-4 space-y-2">
          <p className="text-sm font-medium">ログインキーとは</p>
          <p className="text-sm text-muted-foreground leading-relaxed">
            登録時に保存した <span className="font-mono">sikotter-login-key-….txt</span> をログイン画面の「ログインキーファイルでログイン」から選ぶと、
            パスフレーズを入力せずにログインできます。ファイルを作り直すと、それまでのキーは使えなくなります。
            キーの有効期限は発行から 365 日です。期限が切れたら、この画面で作り直してください。
          </p>
        </div>

        {profile?.account_number && (
          <div className="text-sm text-muted-foreground">
            アカウント番号: <span className="font-mono text-foreground">{profile.account_number}</span>
          </div>
        )}

        <label className="block space-y-1">
          <span className="text-sm font-medium">現在のパスフレーズ</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            placeholder="ログインキーの発行に必要です"
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </label>

        <button
          type="button"
          onClick={issueKey}
          disabled={issuing}
          className="w-full rounded-full bg-primary px-4 py-2.5 font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {issuing ? "発行中..." : issued ? "ログインキーを作り直す" : "ログインキーを発行する"}
        </button>
        <p className="text-xs text-muted-foreground">
          発行したキーはこの画面を閉じると再表示できません。必ずファイルを保存してください。
        </p>
      </div>

      {issued && (
        <div className="px-4 py-4 space-y-3">
          <div className="rounded-xl border border-primary/40 bg-primary/5 p-4 space-y-2">
            <p className="text-xs text-muted-foreground">新しいログインキー</p>
            <p className="font-mono text-sm md:text-base break-all select-all">{issued.key}</p>
          </div>
          <button
            type="button"
            onClick={download}
            className="flex w-full items-center justify-center gap-2 rounded-full border border-border px-4 py-2.5 font-bold hover:bg-secondary/50"
          >
            <Download className="h-4 w-4" />
            ファイルを保存（.txt）
          </button>
          <p className="text-xs text-amber-500 leading-relaxed">
            作り直す前のログインキーは無効になりました。古いファイルは削除してください。
          </p>
        </div>
      )}

      {!issued && (
        <div className="flex items-center gap-3 px-4 py-4 text-sm text-muted-foreground">
          <Key className="h-4 w-4 flex-shrink-0" />
          <span>現在のキーは表示できません（ハッシュのみ保存しています）。</span>
        </div>
      )}
    </div>
  );
}
