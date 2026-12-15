"use client";

interface Member { id: number; username: string; display_name: string; avatar_url: string | null; }

interface AddMemberModalProps {
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  searchResults: Member[];
  members: Member[];
  onSearch: (q: string) => void;
  onAdd: (id: number) => void;
  onRemove: (id: number) => void;
  onClose: () => void;
}

export function AddMemberModal({ searchQuery, setSearchQuery, searchResults, members, onSearch, onAdd, onRemove, onClose }: AddMemberModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-background rounded-2xl w-full max-w-md mx-4 overflow-hidden max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div className="flex items-center gap-4">
            <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground">✕</button>
            <h2 className="font-bold text-lg">メンバーを追加</h2>
          </div>
        </div>
        <div className="p-4">
          <input type="text" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); onSearch(e.target.value); }} placeholder="ユーザーを検索" className="w-full rounded-full bg-secondary py-2.5 px-4 text-sm outline-none border border-transparent focus:bg-background focus:border-primary" />
        </div>
        <div className="flex-1 overflow-y-auto">
          {searchResults.map((user) => {
            const isMember = members.some((m) => m.id === user.id);
            return (
              <div key={user.id} className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/50">
                <img src={user.avatar_url || "/default-avatar-v2.png"} alt="" className="h-10 w-10 rounded-full object-cover" />
                <div className="flex-1 min-w-0">
                  <span className="font-bold">{user.display_name}</span>
                  <p className="text-muted-foreground text-sm">@{user.username}</p>
                </div>
                <button type="button" onClick={() => isMember ? onRemove(user.id) : onAdd(user.id)} className={`rounded-full px-4 py-1.5 text-sm font-bold ${isMember ? "border border-border hover:border-red-300 hover:text-red-600" : "bg-foreground text-background hover:bg-foreground/90"}`}>
                  {isMember ? "削除" : "追加"}
                </button>
              </div>
            );
          })}
          {searchQuery && searchResults.length === 0 && <div className="p-8 text-center text-muted-foreground">ユーザーが見つかりません</div>}
        </div>
      </div>
    </div>
  );
}
