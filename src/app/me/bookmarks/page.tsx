"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Post = { id: number; content: string; username: string; display_name: string; created_at: string };

export default function BookmarksPage() {
  const [posts, setPosts] = useState<Post[] | null>(null);
  useEffect(() => {
    fetch("/api/ai/bookmarks?limit=50").then(async (r) => {
      if (r.status === 401) { window.location.href = "/login"; return; }
      if (r.ok) setPosts((await r.json()).posts);
    }).catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-black px-6 py-10 text-white">
      <div className="mx-auto w-full max-w-xl space-y-5">
        <h1 className="text-2xl font-bold">ブックマーク（閲覧）</h1>
        <p className="text-xs text-gray-500"><Link href="/me" className="underline">自分のMuseへ戻る</Link></p>
        {posts === null ? <p className="text-gray-400">読み込み中…</p> :
          posts.length === 0 ? <p className="text-gray-400">ブックマークはまだありません。</p> : (
          <ul className="divide-y divide-gray-800">
            {posts.map((p) => (
              <li key={p.id} className="py-3">
                <Link href={`/${p.username}`} className="font-bold hover:underline">{p.display_name}</Link>
                <span className="text-gray-500"> @{p.username}</span>
                <Link href={`/post/${p.id}`} className="block whitespace-pre-wrap text-sm text-gray-200 hover:underline">{p.content}</Link>
                <span className="text-xs text-gray-600">{p.created_at}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
