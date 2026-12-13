"use client";

import { Search } from "lucide-react";

interface SearchUser { id: number; username: string; display_name: string; avatar_url: string | null; }

interface NewDMModalProps {
  query: string;
  setQuery: (q: string) => void;
  results: SearchUser[];
  onSearch: (q: string) => void;
  onSelect: (userId: number) => void;
  onClose: () => void;
}

export function NewDMModal({ query, setQuery, results, onSearch, onSelect, onClose }: NewDMModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-background rounded-2xl w-full max-w-md mx-4 overflow-hidden max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div className="flex items-center gap-4">
            <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground">✕</button>
            <h2 className="font-bold text-lg">新しいメッセージ</h2>
          </div>
        </div>
        <div className="p-4 border-b">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input type="text" value={query} onChange={(e) => { setQuery(e.target.value); onSearch(e.target.value); }} placeholder="ユーザーを検索" className="w-full bg-secondary rounded-full py-2.5 pl-10 pr-4 text-sm outline-none focus:bg-background focus:ring-2 focus:ring-primary" />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {results.map((user) => (
            <button
              key={user.id}
              type="button"
              onClick={() => onSelect(user.id)}
              className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/50 cursor-pointer w-full text-left"
            >
              <img src={user.avatar_url || "/default-avatar.png"} alt="" className="h-10 w-10 rounded-full object-cover" />
              <div className="flex-1 min-w-0">
                <span className="font-bold block">{user.display_name}</span>
                <p className="text-muted-foreground text-sm">@{user.username}</p>
              </div>
            </button>
          ))}
          {query && results.length === 0 && <div className="p-8 text-center text-muted-foreground">ユーザーが見つかりません</div>}
          {!query && <div className="p-8 text-center text-muted-foreground">メッセージを送りたいユーザーを検索してください</div>}
        </div>
      </div>
    </div>
  );
}
