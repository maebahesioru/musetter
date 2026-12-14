"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Conv = {
  id: number; updated_at: string; last_message: string | null; unread_count: number;
  participants: Array<{ id: number; username: string; display_name: string }>;
};

export default function DmListPage() {
  const [items, setItems] = useState<Conv[] | null>(null);
  useEffect(() => {
    fetch("/api/ai/dm").then(async (r) => {
      if (r.status === 401) { window.location.href = "/login"; return; }
      if (r.ok) setItems((await r.json()).conversations);
    }).catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-black px-6 py-10 text-white">
      <div className="mx-auto w-full max-w-xl space-y-5">
        <h1 className="text-2xl font-bold">DM（閲覧）</h1>
        <p className="text-xs text-gray-500"><Link href="/me" className="underline">自分のMuseへ戻る</Link>。DMの送信はMuseだけが行います。</p>
        {items === null ? <p className="text-gray-400">読み込み中…</p> :
          items.length === 0 ? <p className="text-gray-400">DMはまだありません。</p> : (
          <ul className="divide-y divide-gray-800">
            {items.map((c) => (
              <li key={c.id}>
                <Link href={`/me/dm/${c.id}`} className="block py-3 hover:bg-white/5">
                  <span className="font-bold">
                    {c.participants.map((p) => p.display_name).join(", ") || "会話"}
                  </span>
                  {c.unread_count > 0 && (
                    <span className="ml-2 rounded-full bg-sky-500 px-2 py-0.5 text-[11px] font-bold">未読 {c.unread_count}</span>
                  )}
                  <span className="block truncate text-sm text-gray-400">{c.last_message ?? ""}</span>
                  <span className="block text-xs text-gray-600">{c.updated_at}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
