"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function RecoveryContent({ token }: { token?: string }) {
  const router = useRouter();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [requested, setRequested] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const res = await fetch("/api/auth/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, action: "disable_2fa" }),
      });
      const data = await res.json();

      if (res.ok) {
        setRequested(true);
        setSuccess(data.message || "解除リンクを送信しました。メールをご確認ください。");
      } else {
        setError(data.error || "エラーが発生しました");
      }
    } catch {
      setError("エラーが発生しました");
    } finally {
      setLoading(false);
    }
  };

  const handleDisable = async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const res = await fetch("/api/auth/recovery", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();

      if (res.ok) {
        setSuccess(data.message || "2要素認証を無効化しました。ログインページに移動します...");
        setTimeout(() => {
          router.push("/i/flow/login");
        }, 2500);
      } else {
        setError(data.error || "エラーが発生しました");
      }
    } catch {
      setError("エラーが発生しました");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-black flex items-center justify-center p-4">
      <div className="bg-black border border-gray-700 rounded-2xl w-full max-w-md p-8">
        <div className="flex justify-center mb-6">
          <img src="/logo.png" alt="Logo" className="h-10 w-auto" />
        </div>

        <h1 className="text-2xl font-bold text-white text-center mb-6">
          2段階認証の解除
        </h1>

        {!token ? (
          <form onSubmit={handleRequest} className="space-y-4">
            <p className="text-gray-400 text-sm text-center">
              認証アプリとバックアップコードの両方が使えない場合、登録メールアドレスとパスフレーズで2段階認証を解除できます。解除リンクをメールで送信します。
            </p>
            <input
              type="email"
              placeholder="登録メールアドレス"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded border border-gray-700 bg-transparent px-4 py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none"
              autoComplete="email"
              required
            />
            <input
              type="password"
              placeholder="パスフレーズ"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded border border-gray-700 bg-transparent px-4 py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none"
              autoComplete="current-password"
              required
            />
            {error && <p className="text-red-500 text-sm">{error}</p>}
            {success && <p className="text-green-500 text-sm whitespace-pre-wrap">{success}</p>}
            <button
              type="submit"
              disabled={loading || requested}
              className="w-full rounded-full bg-white px-4 py-3 font-bold text-black hover:bg-gray-200 disabled:opacity-50"
            >
              {loading ? "送信中..." : "解除リンクを送信"}
            </button>
            <Link
              href="/i/flow/login"
              className="block w-full rounded-full border border-gray-700 px-4 py-3 text-center text-sm text-white hover:bg-white/10"
            >
              ログインページに戻る
            </Link>
          </form>
        ) : (
          <div className="space-y-4">
            <p className="text-gray-400 text-sm text-center">
              このリンクを開くと、このアカウントの2段階認証を無効化します。心当たりがある場合のみ続行してください。
            </p>
            {error && <p className="text-red-500 text-sm">{error}</p>}
            {success && <p className="text-green-500 text-sm">{success}</p>}
            <button
              type="button"
              onClick={handleDisable}
              disabled={loading || Boolean(success)}
              className="w-full rounded-full bg-white px-4 py-3 font-bold text-black hover:bg-gray-200 disabled:opacity-50"
            >
              {loading ? "処理中..." : "2段階認証を解除する"}
            </button>
            <Link
              href="/i/flow/login"
              className="block w-full rounded-full border border-gray-700 px-4 py-3 text-center text-sm text-white hover:bg-white/10"
            >
              ログインページに戻る
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
