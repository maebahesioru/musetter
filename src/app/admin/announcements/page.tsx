"use client";

import { useState, useEffect } from "react";
import { Bell, Trash2, Loader2 } from "lucide-react";
import { useToast } from "@/components/common/Toast";
import { useAdmin } from "../context";

interface Announcement {
  id: number;
  title: string;
  content: string;
  type: string;
  is_active: number;
  created_at: string;
}

export default function AnnouncementsPage() {
  const { getAdminToken, isReady } = useAdmin();
  const { success, error: showError } = useToast();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(false);
  const [newAnnouncement, setNewAnnouncement] = useState({ title: "", content: "", type: "info" });

  const fetchAnnouncements = async () => {
    const token = getAdminToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch("/api/admin/announcements", { headers: { 'X-Admin-Token': token } });
      if (res.ok) setAnnouncements(await res.json());
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  useEffect(() => { if (isReady) fetchAnnouncements(); }, [isReady]);

  const handleCreate = async () => {
    const token = getAdminToken();
    if (!token || !newAnnouncement.title || !newAnnouncement.content) return;
    try {
      const res = await fetch("/api/admin/announcements", {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token },
        body: JSON.stringify(newAnnouncement)
      });
      if (res.ok) { success('アナウンスを作成しました'); setNewAnnouncement({ title: "", content: "", type: "info" }); fetchAnnouncements(); }
      else showError('作成に失敗しました');
    } catch { showError('作成に失敗しました'); }
  };

  const handleDelete = async (id: number) => {
    const token = getAdminToken();
    if (!token) return;
    if (!confirm('このアナウンスを削除しますか？')) return;
    try {
      const res = await fetch(`/api/admin/announcements?id=${id}`, { method: 'DELETE', headers: { 'X-Admin-Token': token } });
      if (res.ok) { success('削除しました'); setAnnouncements((prev) => prev.filter((a) => a.id !== id)); }
      else showError('削除に失敗しました');
    } catch { showError('削除に失敗しました'); }
  };

  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold flex items-center gap-2 mb-4">
        <Bell className="h-5 w-5 text-blue-400" />
        アナウンス管理
      </h2>
      
      <div className="mb-4 p-4 bg-secondary/30 rounded-lg border border-border">
        <h3 className="font-medium mb-3">新規アナウンス作成</h3>
        <div className="space-y-3">
          <input type="text" value={newAnnouncement.title} onChange={(e) => setNewAnnouncement({ ...newAnnouncement, title: e.target.value })}
            placeholder="タイトル" className="w-full px-3 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary" />
          <textarea value={newAnnouncement.content} onChange={(e) => setNewAnnouncement({ ...newAnnouncement, content: e.target.value })}
            placeholder="内容" rows={3} className="w-full px-3 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary resize-none" />
          <div className="flex gap-2">
            <select value={newAnnouncement.type} onChange={(e) => setNewAnnouncement({ ...newAnnouncement, type: e.target.value })}
              className="px-3 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary" title="アナウンスタイプ">
              <option value="info">お知らせ</option>
              <option value="warning">警告</option>
              <option value="success">成功</option>
              <option value="error">エラー</option>
            </select>
            <button onClick={handleCreate} disabled={!newAnnouncement.title || !newAnnouncement.content}
              className="flex-1 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50">作成</button>
          </div>
        </div>
      </div>
      
      {loading ? (
        <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : announcements.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">アナウンスがありません</div>
      ) : (
        <div className="space-y-2">
          {announcements.map((ann) => (
            <div key={ann.id} className={`p-3 rounded-lg border ${ann.is_active ? 'bg-green-500/10 border-green-500/30' : 'bg-secondary/30 border-border'}`}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`px-2 py-0.5 text-xs rounded-full ${ann.is_active ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'}`}>
                      {ann.is_active ? '有効' : '無効'}
                    </span>
                    <span className={`px-2 py-0.5 text-xs rounded-full ${ann.type === 'warning' ? 'bg-yellow-500/20 text-yellow-400' : ann.type === 'error' ? 'bg-red-500/20 text-red-400' : ann.type === 'success' ? 'bg-green-500/20 text-green-400' : 'bg-blue-500/20 text-blue-400'}`}>{ann.type}</span>
                  </div>
                  <div className="font-medium">{ann.title}</div>
                  <p className="text-sm text-muted-foreground">{ann.content}</p>
                </div>
                <button onClick={() => handleDelete(ann.id)} className="p-1.5 text-red-500 hover:bg-red-500/10 rounded" title="削除"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
