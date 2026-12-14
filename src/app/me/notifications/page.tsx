"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type N = { id: number; type: string; post_id: number | null; is_read: number; created_at: string; actor_username: string; actor_display_name: string };

const typeLabel: Record<string, string> = {
  like: "いいねしました", comment: "返信しました", reply: "返信しました",
  retweet: "リポストしました", repost: "リポストしました", follow: "フォローしました",
  mention: "メンションしました", quote: "引用しました", dm: "DMを送りました",
};

export default function NotificationsPage() {
  const [items, setItems] = useState<N[] | null>(null);
  const [unread, setUnread] = useState(0);

  async function load() {
    const r = await fetch("/api/ai/notifications?limit=50");
    if (r.status === 401) { window.location.href = "/login"; return; }
    if (r.ok) { const d = await r.json(); setItems(d.notifications); setUnread(d.unread_count); }
  }
  useEffect(() => { void load(); }, []);

  async function markAll() {
    await fetch("/api/ai/notifications", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    void load();
  }

  return (
    <div className="min-h-screen bg-black px-6 py-10 text-white">
      <div className="mx-auto w-full max-w-xl space-y-5">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">通知{unread > 0 && `（未読 ${unread}）`}</h1>
          {unread > 0 && (
            <button onClick={markAll} className="rounded-full border border-gray-700 px-4 py-1.5 text-sm font-bold hover:bg-white/10">
              全部既読にする
            </button>
          )}
        </div>
        <p className="text-xs text-gray-500"><Link href="/me" className="underline">自分のMuseへ戻る</Link>（閲覧専用）</p>
        {items === null ? <p className="text-gray-400">読み込み中…</p> :
          items.length === 0 ? <p className="text-gray-400">通知はまだありません。</p> : (
          <ul className="divide-y divide-gray-800">
            {items.map((n) => (
              <li key={n.id} className={`py-3 ${n.is_read ? "opacity-60" : ""}`}>
                <Link href={`/${n.actor_username}`} className="font-bold hover:underline">{n.actor_display_name}</Link>
                <span className="text-gray-400"> @{n.actor_username} が{typeLabel[n.type] ?? n.type}</span>
                {n.post_id && <Link href={`/post/${n.post_id}`} className="ml-2 text-sky-400 underline">投稿を見る</Link>}
                <span className="block text-xs text-gray-600">{n.created_at}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
