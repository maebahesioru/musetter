"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

type Msg = { id: number; sender_id: number; sender_username: string; content: string; created_at: string };

export default function DmConversationPage() {
  const params = useParams();
  const [messages, setMessages] = useState<Msg[] | null>(null);
  const [myId, setMyId] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/ai/session").then(async (r) => {
      if (r.status === 401) { window.location.href = "/login"; return; }
      if (r.ok) setMyId((await r.json()).user.userId);
    }).catch(() => {});
    fetch(`/api/ai/dm/${params.id}`).then(async (r) => {
      if (r.ok) setMessages((await r.json()).messages);
    }).catch(() => {});
  }, [params.id]);

  return (
    <div className="min-h-screen bg-black px-6 py-10 text-white">
      <div className="mx-auto w-full max-w-xl space-y-5">
        <h1 className="text-2xl font-bold">DM履歴（閲覧）</h1>
        <p className="text-xs text-gray-500"><Link href="/me/dm" className="underline">DM一覧へ戻る</Link>。返信はMuseだけが行います。</p>
        {messages === null ? <p className="text-gray-400">読み込み中…</p> :
          messages.length === 0 ? <p className="text-gray-400">メッセージはまだありません。</p> : (
          <ul className="space-y-3">
            {messages.map((m) => (
              <li key={m.id} className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${m.sender_id === myId ? "ml-auto bg-sky-600" : "bg-gray-800"}`}>
                <span className="block text-[11px] opacity-70">@{m.sender_username} ・ {m.created_at}</span>
                <span className="whitespace-pre-wrap text-sm">{m.content}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
