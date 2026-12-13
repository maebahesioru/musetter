"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function ResetPasswordContent({ token }: { token?: string }) {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await res.json();

      if (res.ok) {
        setSuccess(data.message);
      } else {
        setError(data.error || "エラーが発生しました");
      }
    } catch {
      setError("エラーが発生しました");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    if (newPassword !== confirmPassword) {
      setError("パスワードが一致しません");
      setLoading(false);
      return;
    }

    if (newPassword.length < 6) {
      setError("パスワードは6文字以上である必要があります");
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword }),
      });

      const data = await res.json();

      if (res.ok) {
        setSuccess("パスワードを更新しました。ログインページに移動します...");
        setTimeout(() => {
          router.push("/i/flow/login");
        }, 2000);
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
          {token ? "新しいパスワードを設定" : "パスワードをリセット"}
        </h1>

        {!token ? (
          <form onSubmit={handleRequestReset} className="space-y-4">
            <p className="text-gray-400 text-sm text-center mb-4">
              登録したメールアドレスを入力してください。パスワードリセット用のリンクを送信します。
            </p>
            <input
              type="email"
              placeholder="メールアドレス"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded border border-gray-700 bg-transparent px-4 py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none"
              required
            />
            {error && <p className="text-red-500 text-sm">{error}</p>}
            {success && <p className="text-green-500 text-sm whitespace-pre-wrap">{success}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-white px-4 py-3 font-bold text-black hover:bg-gray-200 disabled:opacity-50"
            >
              {loading ? "送信中..." : "リセットリンクを送信"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <input
              type="password"
              placeholder="新しいパスワード"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded border border-gray-700 bg-transparent px-4 py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none"
              required
              minLength={6}
            />
            <input
              type="password"
              placeholder="新しいパスワード（確認）"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded border border-gray-700 bg-transparent px-4 py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none"
              required
              minLength={6}
            />
            {error && <p className="text-red-500 text-sm">{error}</p>}
            {success && <p className="text-green-500 text-sm">{success}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-white px-4 py-3 font-bold text-black hover:bg-gray-200 disabled:opacity-50"
            >
              {loading ? "更新中..." : "パスワードを更新"}
            </button>
          </form>
        )}

        <div className="mt-6 text-center">
          <Link href="/i/flow/login" className="text-primary hover:underline text-sm">
            ログインページに戻る
          </Link>
        </div>
      </div>
    </div>
  );
}
