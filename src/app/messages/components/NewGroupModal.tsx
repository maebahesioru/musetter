"use client";

import { Search } from "lucide-react";

interface SearchUser { id: number; username: string; display_name: string; avatar_url: string | null; }

interface NewGroupModalProps {
  groupName: string;
  setGroupName: (name: string) => void;
  selectedMembers: SearchUser[];
  setSelectedMembers: (members: SearchUser[] | ((prev: SearchUser[]) => SearchUser[])) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  searchResults: SearchUser[];
  onSearch: (q: string) => void;
  onCreate: () => void;
  onClose: () => void;
}

export function NewGroupModal({ groupName, setGroupName, selectedMembers, setSelectedMembers, searchQuery, setSearchQuery, searchResults, onSearch, onCreate, onClose }: NewGroupModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-background rounded-2xl w-full max-w-md mx-4 overflow-hidden max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div className="flex items-center gap-4">
            <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground">✕</button>
            <h2 className="font-bold text-lg">グループを作成</h2>
          </div>
          <button type="button" onClick={onCreate} disabled={selectedMembers.length < 1} className="px-4 py-1.5 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 disabled:opacity-50">作成</button>
        </div>
        <div className="p-4 border-b">
          <input type="text" value={groupName} onChange={(e) => setGroupName(e.target.value)} maxLength={50} placeholder="グループ名（任意）" className="w-full bg-secondary rounded-lg py-2.5 px-4 text-sm outline-none focus:bg-background focus:ring-2 focus:ring-primary mb-3" />
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input type="text" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); onSearch(e.target.value); }} placeholder="メンバーを追加" className="w-full bg-secondary rounded-full py-2.5 pl-10 pr-4 text-sm outline-none focus:bg-background focus:ring-2 focus:ring-primary" />
          </div>
          {selectedMembers.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3">
              {selectedMembers.map((member) => (
                <div key={member.id} className="flex items-center gap-2 bg-primary/10 text-primary rounded-full px-3 py-1">
                  <img src={member.avatar_url || "/default-avatar.png"} alt="" className="h-5 w-5 rounded-full object-cover" />
                  <span className="text-sm">{member.display_name}</span>
                  <button type="button" onClick={() => setSelectedMembers((prev) => prev.filter((m) => m.id !== member.id))} className="hover:text-primary/70">✕</button>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="flex-1 overflow-y-auto">
          {searchResults.filter((u) => !selectedMembers.some((m) => m.id === u.id)).map((user) => (
            <div key={user.id} onClick={() => setSelectedMembers((prev) => [...prev, user])} className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/50 cursor-pointer">
              <img src={user.avatar_url || "/default-avatar.png"} alt="" className="h-10 w-10 rounded-full object-cover" />
              <div className="flex-1 min-w-0"><span className="font-bold">{user.display_name}</span><p className="text-muted-foreground text-sm">@{user.username}</p></div>
            </div>
          ))}
          {searchQuery && searchResults.length === 0 && <div className="p-8 text-center text-muted-foreground">ユーザーが見つかりません</div>}
          {!searchQuery && selectedMembers.length < 1 && <div className="p-8 text-center text-muted-foreground">メンバーを1人以上選択してください</div>}
        </div>
      </div>
    </div>
  );
}
