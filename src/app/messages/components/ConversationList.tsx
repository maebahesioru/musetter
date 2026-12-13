"use client";

import { Search, Settings, Mail } from "lucide-react";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";
import { parseDbDate } from "@/lib/utils/date";

interface Participant { id: number; username: string; display_name: string; avatar_url: string | null; }
interface Conversation { id: number; updated_at: string; last_message: string | null; last_message_at: string | null; unread_count: number; is_group?: number | boolean; group_name?: string | null; participants: Participant[]; }

interface ConversationListProps {
  conversations: Conversation[];
  selectedId: number | null;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  loading: boolean;
  onSelect: (conv: Conversation) => void;
  onNewDM: () => void;
  onNewGroup: () => void;
}

export function ConversationList({ conversations, selectedId, searchQuery, setSearchQuery, loading, onSelect, onNewDM, onNewGroup }: ConversationListProps) {
  const formatTime = (dateString: string) => {
    const date = parseDbDate(dateString);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return date.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });
    if (diffDays < 7) return formatDistanceToNow(date, { locale: ja, addSuffix: false });
    return date.toLocaleDateString("ja-JP", { month: "short", day: "numeric" });
  };

  // 検索語が空のときは全件表示する。participants が空（相手が退会済み）の会話も
  // ここで除外すると一覧から消えるため、絞り込みは検索時のみ行う。
  const query = searchQuery.trim().toLowerCase();
  const filtered = query
    ? conversations.filter((conv) =>
        conv.participants.some((p) =>
          (p.display_name ?? "").toLowerCase().includes(query) || (p.username ?? "").toLowerCase().includes(query)
        )
      )
    : conversations;

  return (
    <>
      <div className="sticky top-0 z-20 bg-background border-b border-border">
        <div className="flex items-center justify-between px-4 py-3">
          <h1 className="text-xl font-bold">メッセージ</h1>
          <div className="flex items-center gap-2">
            <Link href="/messages/settings" className="p-2 rounded-full hover:bg-secondary" aria-label="設定"><Settings className="h-5 w-5" /></Link>
            <button type="button" onClick={onNewDM} className="p-2 rounded-full hover:bg-secondary" aria-label="新しいメッセージ"><Mail className="h-5 w-5" /></button>
            <button type="button" onClick={onNewGroup} className="p-2 rounded-full hover:bg-secondary" aria-label="グループを作成" title="グループDMを作成">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>
            </button>
          </div>
        </div>
        <div className="px-4 pb-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input type="text" placeholder="ダイレクトメッセージを検索" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full bg-secondary rounded-full py-2 pl-10 pr-4 text-sm outline-none focus:bg-background focus:ring-2 focus:ring-primary" />
          </div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="p-8 text-center text-muted-foreground">読み込み中...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground"><Mail className="h-12 w-12 mx-auto mb-4 text-muted-foreground/50" /><p>メッセージはありません</p></div>
        ) : (
          filtered.map((conv) => {
            const participant = conv.participants[0];
            const isGroup = !!conv.is_group || conv.participants.length > 1;
            const partnerName = isGroup ? (conv.group_name || "グループ") : (participant?.display_name || "退会したユーザー");
            const partnerHandle = participant?.username || "unknown";
            const memberLabel = isGroup ? String(conv.participants.length + 1) + "人のグループ" : "@" + partnerHandle;
            return (
              <div key={conv.id} onClick={() => onSelect(conv)} className={`flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-secondary/50 transition-colors ${selectedId === conv.id ? "bg-secondary" : ""}`}>
                <img src={participant?.avatar_url || "/default-avatar.png"} alt="" className="h-12 w-12 rounded-full object-cover" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="font-bold truncate">{partnerName}</span>
                    <span className="text-xs text-muted-foreground">{conv.last_message_at && formatTime(conv.last_message_at)}</span>
                  </div>
                  <div className="flex items-center gap-1"><span className="text-sm text-muted-foreground truncate">{memberLabel}</span></div>
                  <p className="text-sm text-muted-foreground truncate">{conv.last_message || "会話を開始"}</p>
                </div>
                {conv.unread_count > 0 && <div className="h-2 w-2 rounded-full bg-primary" />}
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
