"use client";

import { useState, useEffect } from "react";
import { Coins, RotateCcw, Loader2 } from "lucide-react";
import { useToast } from "@/components/common/Toast";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { useAdmin } from "../context";

interface UserForCoins {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  balance: number;
}

export default function CoinsPage() {
  const { getAdminToken, isReady } = useAdmin();
  const { success, error: showError } = useToast();
  const [users, setUsers] = useState<UserForCoins[]>([]);
  const [search, setSearch] = useState("");
  const [selectedUser, setSelectedUser] = useState<UserForCoins | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [action, setAction] = useState<"grant" | "confiscate">("grant");
  const [resetLoading, setResetLoading] = useState(false);
  const [showResetDialog, setShowResetDialog] = useState(false);

  const searchUsers = async () => {
    const token = getAdminToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/coins?search=${encodeURIComponent(search)}`, { headers: { 'X-Admin-Token': token } });
      if (res.ok) setUsers(await res.json());
    } catch { showError('ユーザー検索に失敗しました'); } finally { setLoading(false); }
  };

  useEffect(() => { if (isReady) searchUsers(); }, [isReady]);

  const handleCoinAction = async () => {
    if (!selectedUser || !amount) return;
    const token = getAdminToken();
    if (!token) return;
    const amountNum = parseInt(amount);
    if (isNaN(amountNum) || amountNum <= 0) { showError('有効な金額を入力してください'); return; }
    if (action === "confiscate" && !confirm(`${selectedUser.display_name}から${amountNum}コインを没収しますか？`)) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/coins', {
        method: action === "grant" ? 'POST' : 'DELETE',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token },
        body: JSON.stringify({ userId: selectedUser.id, amount: amountNum, reason: reason || (action === "grant" ? '管理者からの付与' : '管理者による没収') }),
      });
      if (res.ok) { const data = await res.json(); success(data.message); setSelectedUser(null); setAmount(""); setReason(""); setAction("grant"); searchUsers(); }
      else { const data = await res.json(); showError(data.error || '処理に失敗しました'); }
    } catch { showError('処理に失敗しました'); } finally { setLoading(false); }
  };


  const handleEconomyReset = async () => {
    const token = getAdminToken();
    if (!token) return;
    setResetLoading(true);
    try {
      const res = await fetch('/api/admin/coins', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token },
        body: JSON.stringify({ resetAmount: 100 }),
      });
      if (res.ok) { const data = await res.json(); success(data.message); searchUsers(); }
      else { const data = await res.json(); showError(data.error || '経済リセットに失敗しました'); }
    } catch { showError('経済リセットに失敗しました'); } finally { setResetLoading(false); setShowResetDialog(false); }
  };

  return (
    <div className="p-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Coins className="h-5 w-5 text-yellow-400" />
          ヒカマコイン管理
        </h2>
        <button type="button" onClick={() => setShowResetDialog(true)} disabled={resetLoading}
          className="flex items-center gap-2 px-4 py-2 bg-red-500/10 text-red-500 border border-red-500/30 rounded-lg hover:bg-red-500/20 disabled:opacity-50">
          {resetLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
          経済リセット
        </button>
      </div>
      
      <div className="mb-4 flex gap-2">
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ユーザー名で検索..."
          className="flex-1 px-4 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary"
          onKeyDown={(e) => e.key === 'Enter' && searchUsers()} />
        <button onClick={searchUsers} disabled={loading} className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50">検索</button>
      </div>
      
      {selectedUser && (
        <div className={`mb-4 p-4 rounded-lg border ${action === "confiscate" ? "bg-red-500/10 border-red-500/30" : "bg-primary/10 border-primary/30"}`}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <img src={selectedUser.avatar_url || '/default-avatar.png'} alt={selectedUser.display_name} className="h-10 w-10 rounded-full" />
              <div><div className="font-medium">{selectedUser.display_name}</div><div className="text-sm text-muted-foreground">@{selectedUser.username}</div></div>
            </div>
            <div className="text-right"><div className="text-sm text-muted-foreground">現在の残高</div><div className="font-bold text-yellow-500">{selectedUser.balance.toLocaleString()} コイン</div></div>
          </div>
          <div className="flex gap-2 mb-3">
            <button onClick={() => setAction("grant")} className={`flex-1 py-2 rounded-lg font-medium transition-colors ${action === "grant" ? "bg-yellow-500 text-black" : "bg-secondary text-muted-foreground hover:bg-secondary/80"}`}>付与</button>
            <button onClick={() => setAction("confiscate")} className={`flex-1 py-2 rounded-lg font-medium transition-colors ${action === "confiscate" ? "bg-red-500 text-white" : "bg-secondary text-muted-foreground hover:bg-secondary/80"}`}>没収</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div><label className="block text-sm font-medium mb-1">{action === "grant" ? "付与額" : "没収額"}</label>
              <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={action === "grant" ? "例: 1000" : `最大: ${selectedUser.balance}`}
                min="1" max={action === "grant" ? 1000000 : selectedUser.balance} className="w-full px-3 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary" /></div>
            <div><label className="block text-sm font-medium mb-1">理由（任意）</label>
              <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={action === "grant" ? "例: イベント報酬" : "例: 規約違反"}
                className="w-full px-3 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary" /></div>
          </div>
          <div className="flex gap-2 mt-3">
            <button onClick={handleCoinAction} disabled={loading || !amount}
              className={`flex-1 py-2 rounded-lg font-medium disabled:opacity-50 flex items-center justify-center gap-2 ${action === "grant" ? "bg-yellow-500 text-black hover:bg-yellow-400" : "bg-red-500 text-white hover:bg-red-400"}`}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Coins className="h-4 w-4" />}
              {action === "grant" ? "コインを付与" : "コインを没収"}
            </button>
            <button onClick={() => { setSelectedUser(null); setAction("grant"); }} className="px-4 py-2 bg-secondary rounded-lg hover:bg-secondary/80">キャンセル</button>
          </div>
        </div>
      )}
      
      <div className="space-y-2">
        {loading && !selectedUser ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : users.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">ユーザーが見つかりません</div>
        ) : (
          users.map((user) => (
            <button key={user.id} onClick={() => setSelectedUser(user)}
              className={`w-full flex items-center justify-between p-3 rounded-lg transition-colors ${selectedUser?.id === user.id ? 'bg-primary/20' : 'bg-secondary/30 hover:bg-secondary/50'}`}>
              <div className="flex items-center gap-3">
                <img src={user.avatar_url || '/default-avatar.png'} alt={user.display_name} className="h-10 w-10 rounded-full" />
                <div className="text-left"><div className="font-medium">{user.display_name}</div><div className="text-sm text-muted-foreground">@{user.username}</div></div>
              </div>
              <div className="text-right"><div className="font-bold text-yellow-500">{user.balance.toLocaleString()}</div><div className="text-xs text-muted-foreground">コイン</div></div>
            </button>
          ))
        )}
      </div>
      
      <ConfirmDialog isOpen={showResetDialog} onClose={() => setShowResetDialog(false)} onConfirm={handleEconomyReset}
        title="経済リセット" message="全ユーザーの残高を100コインにリセットします。トランザクション履歴も削除されます。この操作は取り消せません。"
        confirmText="リセット実行" cancelText="キャンセル" variant="danger" isLoading={resetLoading} />
    </div>
  );
}
