"use client";

import { useState, useEffect } from "react";
import { Megaphone, Trash2, Loader2 } from "lucide-react";
import { useToast } from "@/components/common/Toast";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { useAdmin } from "../context";
import { parseDbDate } from "@/lib/utils/date";

interface Ad {
  id: number;
  user_id: number;
  username: string;
  display_name: string;
  content: string;
  status: string;
  starts_at: string;
  ends_at: string;
  created_at: string;
}

function getAdStatus(ad: Ad): { label: string; isActive: boolean } {
  const now = new Date();
  const endsAt = parseDbDate(ad.ends_at);
  const startsAt = parseDbDate(ad.starts_at);
  
  if (ad.status !== 'active') {
    return { label: ad.status, isActive: false };
  }
  if (endsAt < now) {
    return { label: '終了', isActive: false };
  }
  if (startsAt > now) {
    return { label: '予約中', isActive: false };
  }
  return { label: '掲載中', isActive: true };
}

export default function AdsPage() {
  const { getAdminToken, isReady } = useAdmin();
  const { success, error: showError } = useToast();
  const [ads, setAds] = useState<Ad[]>([]);
  const [loading, setLoading] = useState(false);
  const [showDeleteAllDialog, setShowDeleteAllDialog] = useState(false);
  const [deleteAllLoading, setDeleteAllLoading] = useState(false);

  const fetchAds = async () => {
    const token = getAdminToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch("/api/admin/ads", { headers: { 'X-Admin-Token': token } });
      if (res.ok) setAds(await res.json());
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  useEffect(() => { if (isReady) fetchAds(); }, [isReady]);

  const handleDeleteAd = async (adId: number) => {
    const token = getAdminToken();
    if (!token) return;
    if (!confirm('この広告を削除しますか？')) return;
    try {
      const res = await fetch(`/api/admin/ads?id=${adId}`, { method: 'DELETE', headers: { 'X-Admin-Token': token } });
      if (res.ok) { success('広告を削除しました'); fetchAds(); }
      else showError('削除に失敗しました');
    } catch { showError('削除に失敗しました'); }
  };

  const handleDeleteAllAds = async () => {
    const token = getAdminToken();
    if (!token) return;
    setDeleteAllLoading(true);
    try {
      const res = await fetch('/api/admin/ads?deleteAll=true', { method: 'DELETE', headers: { 'X-Admin-Token': token } });
      if (res.ok) { const data = await res.json(); success(data.message || '全広告を削除しました'); setAds([]); }
      else showError('削除に失敗しました');
    } catch { showError('削除に失敗しました'); } finally { setDeleteAllLoading(false); setShowDeleteAllDialog(false); }
  };

  return (
    <div className="p-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Megaphone className="h-5 w-5 text-blue-400" />
          広告管理
        </h2>
        <button type="button" onClick={() => setShowDeleteAllDialog(true)} disabled={deleteAllLoading || ads.length === 0}
          className="flex items-center gap-2 px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 disabled:opacity-50">
          {deleteAllLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          全広告削除
        </button>
      </div>
      
      {loading ? (
        <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : ads.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">広告がありません</div>
      ) : (
        <div className="space-y-3">
          {ads.map((ad) => (
            <div key={ad.id} className="p-4 bg-secondary/30 rounded-lg border border-border">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2">
                    {(() => {
                      const status = getAdStatus(ad);
                      return (
                        <span className={`px-2 py-0.5 text-xs rounded-full ${status.isActive ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'}`}>
                          {status.label}
                        </span>
                      );
                    })()}
                    <span className="text-sm text-muted-foreground">@{ad.username}</span>
                    <span className="text-xs text-muted-foreground">
                      {parseDbDate(ad.starts_at).toLocaleDateString('ja-JP')} 〜 {parseDbDate(ad.ends_at).toLocaleDateString('ja-JP')}
                    </span>
                  </div>
                  <p className="text-foreground whitespace-pre-wrap">{ad.content}</p>
                </div>
                <button onClick={() => handleDeleteAd(ad.id)} className="ml-4 p-2 text-red-500 hover:bg-red-500/10 rounded-lg" title="削除">
                  <Trash2 className="h-5 w-5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      
      <ConfirmDialog isOpen={showDeleteAllDialog} onClose={() => setShowDeleteAllDialog(false)} onConfirm={handleDeleteAllAds}
        title="全広告削除" message="全ての広告を削除します。この操作は取り消せません。荒らし対策として使用してください。"
        confirmText="全削除実行" cancelText="キャンセル" variant="danger" isLoading={deleteAllLoading} />
    </div>
  );
}
