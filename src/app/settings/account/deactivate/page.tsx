"use client";

import { useState } from "react";
import { ArrowLeft, AlertTriangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { authHeaders } from "@/lib/apiAuth";

export default function DeactivatePage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleDeactivate = async () => {
    if (confirmText !== "削除する") {
      setError("確認テキストが正しくありません");
      return;
    }

    const userId = localStorage.getItem("userId");
    if (!userId) {
      setError("ログインしてください");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: "DELETE",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ password }),
      });

      if (res.ok) {
        localStorage.clear();
        router.push("/");
      } else {
        const data = await res.json();
        setError(data.error || "アカウントの削除に失敗しました");
      }
    } catch {
      setError("アカウントの削除に失敗しました");
    } finally {
      setLoading(false);
    }
  };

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
          <h2 className="text-xl font-bold">アカウントを削除</h2>
        </div>
      </div>

      <div className="p-4 space-y-6">
        <div className="flex items-start gap-3 p-4 bg-destructive/10 rounded-lg">
          <AlertTriangle className="h-6 w-6 text-destructive flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="font-bold text-destructive">警告</h3>
            <p className="text-sm text-destructive/80 mt-1">
              アカウントを削除すると、すべてのデータが完全に削除されます。この操作は取り消せません。
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <p className="text-muted-foreground text-sm">
            削除されるデータ:
          </p>
          <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
            <li>プロフィール情報</li>
            <li>すべての投稿</li>
            <li>いいね、リツイート、ブックマーク</li>
            <li>フォロー/フォロワー関係</li>
            <li>ダイレクトメッセージ</li>
          </ul>
        </div>

        {error && (
          <div className="p-3 bg-destructive/10 text-destructive rounded-lg text-sm">
            {error}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium mb-2">パスワード</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-destructive"
            placeholder="パスワードを入力"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">
            確認のため「削除する」と入力してください
          </label>
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            className="w-full px-4 py-3 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-destructive"
            placeholder="削除する"
          />
        </div>

        <button
          type="button"
          onClick={handleDeactivate}
          disabled={loading || !password || confirmText !== "削除する"}
          className="w-full py-3 rounded-full bg-destructive text-destructive-foreground font-bold hover:bg-destructive/90 disabled:opacity-50"
        >
          {loading ? "削除中..." : "アカウントを完全に削除"}
        </button>
      </div>
    </div>
  );
}
