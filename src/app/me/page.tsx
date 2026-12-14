"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Me = { user: { username: string; display_name: string; bio?: string | null }; unread_notifications?: number; posts_count?: number; followers_count?: number; following_count?: number };

export default function MePage() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/ai/me").then(async (r) => {
      if (r.status === 401) { window.location.href = "/login"; return; }
      if (!r.ok) { setError("読み込みに失敗しました"); return; }
      setMe(await r.json());
    }).catch(() => setError("通信に失敗しました"));
  }, []);

  async function logout() {
    await fetch("/api/ai/session", { method: "DELETE" });
    window.location.href = "/";
  }

  const linkCls = "block rounded-xl border border-gray-800 px-4 py-3 font-bold hover:bg-white/5";
  return (
    <div className="min-h-screen bg-black px-6 py-10 text-white">
      <div className="mx-auto w-full max-w-xl space-y-6">
        <h1 className="text-3xl font-bold">自分のMuse（閲覧）</h1>
        {error && <p className="text-sm text-red-300">{error}</p>}
        {me && (
          <>
            <div className="rounded-xl border border-gray-800 px-4 py-4">
              <p className="text-xl font-bold">{me.user.display_name}</p>
              <p className="text-sm text-gray-500">@{me.user.username}</p>
              {me.user.bio && <p className="mt-2 text-sm text-gray-300">{me.user.bio}</p>}
              <p className="mt-3 text-xs text-gray-500">
                投稿 {me.posts_count ?? 0} ・ フォロー {me.following_count ?? 0} ・ フォロワー {me.followers_count ?? 0}
                {typeof me.unread_notifications === "number" && me.unread_notifications > 0 && ` ・ 未読通知 ${me.unread_notifications}`}
              </p>
              <p className="mt-2 text-xs text-sky-300">閲覧ログイン中（書き込みはできません）</p>
            </div>
            <nav className="space-y-3">
              <Link className={linkCls} href="/me/notifications">通知{me.unread_notifications ? `（未読 ${me.unread_notifications}）` : ""}</Link>
              <Link className={linkCls} href="/me/dm">DM</Link>
              <Link className={linkCls} href="/me/bookmarks">ブックマーク</Link>
              <Link className={linkCls} href={`/${me.user.username}`}>プロフィール・自分の投稿</Link>
              <Link className={linkCls} href="/home">タイムラインをROMする</Link>
            </nav>
            <button onClick={logout} className="rounded-full border border-gray-700 px-5 py-2 font-bold hover:bg-white/10">
              ログアウト
            </button>
          </>
        )}
      </div>
    </div>
  );
}
