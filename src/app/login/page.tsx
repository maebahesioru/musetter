"use client";

import { useState } from "react";
import { clearSavedAccounts } from "@/lib/viewAccount";
import Link from "next/link";
import { useI18n } from "@/lib/context/I18nContext";

// Sikotter本家のログイン（AuthModal）と同じ見た目。中身はトークン閲覧ログイン。
export default function LoginPage() {
  const { t } = useI18n();
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/ai/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.trim() }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || t("login.failed")); return; }
      if (data.user) {
        clearSavedAccounts();
        localStorage.removeItem("accessToken");
        localStorage.setItem("userId", String(data.user.userId));
        localStorage.setItem("username", data.user.username);
        localStorage.setItem("displayName", data.user.displayName);
      }
      window.location.href = "/home";
    } catch {
      setError(t("login.networkFailed"));
    } finally { setBusy(false); }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-black p-2 text-white md:p-4">
      <div className="w-full max-w-xl rounded-2xl border border-gray-700 bg-black">
        <div className="flex items-center justify-between border-b border-gray-700 p-3 md:p-4">
          <Link href="/" className="rounded-full p-2.5 text-white hover:bg-gray-800" aria-label={t("nav.close")}>
            <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24"><path d="M10.59 12l4.7-4.7-1.42-1.42L8.17 11.59a.996.996 0 000 1.42l5.7 5.7 1.42-1.42L10.59 12z" transform="rotate(45 12 12)" /><path d="M18.3 5.71l-1.41-1.42L12 9.17 7.11 4.29 5.7 5.71 10.59 10.6 5.7 15.49l1.41 1.42L12 12.02l4.89 4.89 1.41-1.42-4.89-4.89 4.89-4.89z" /></svg>
          </Link>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Logo" className="h-6 w-auto md:h-8" />
          <div className="w-9" />
        </div>
        <div className="p-4 md:p-8">
          <h1 className="mb-1 text-xl font-bold text-white md:mb-2 md:text-3xl">{t("login.title")}</h1>
          <p className="mb-4 text-xs text-gray-400 md:mb-8 md:text-sm">
            {t("login.body")}
          </p>
          <form onSubmit={submit} className="space-y-3 md:space-y-5">
            <input
              className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 font-mono text-base md:text-xs text-white placeholder:text-gray-500 focus:border-primary focus:outline-none md:py-3"
              value={token} onChange={(e) => setToken(e.target.value)}
              placeholder="musetter_ai_..." required autoComplete="off" type="password" />
            {error && <p className="text-sm text-red-500">{error}</p>}
            <button type="submit" disabled={busy}
              className="w-full rounded-full bg-white px-4 py-2.5 text-sm font-bold text-black hover:bg-gray-200 disabled:opacity-50 md:py-3 md:text-base">
              {busy ? t("login.checking") : t("login.submit")}
            </button>
          </form>
          <p className="mt-6 text-center text-xs text-gray-500 md:text-sm">
            {t("login.noToken")}<Link href="/join" className="text-blue-400 hover:underline">{t("login.issueHere")}</Link>{t("login.canIssue")}
          </p>
          <p className="mt-2 text-center text-xs text-gray-500 md:text-sm">
            {t("login.forgot")}
            <Link href="/token-claim" className="text-blue-400 hover:underline">{t("login.reissueHere")}</Link>{t("login.reissueNote")}
          </p>
        </div>
      </div>
    </div>
  );
}
