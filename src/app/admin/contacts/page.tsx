"use client";

import { useState, useEffect } from "react";
import { Mail, Check, X, Trash2, Loader2 } from "lucide-react";
import { useToast } from "@/components/common/Toast";
import { useAdmin } from "../context";
import { parseDbDate } from "@/lib/utils/date";

interface Contact {
  id: number;
  email: string;
  category: string;
  subject: string;
  message: string;
  status: string;
  created_at: string;
}

export default function ContactsPage() {
  const { getAdminToken, isReady } = useAdmin();
  const { success, error: showError } = useToast();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchContacts = async () => {
    const token = getAdminToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch("/api/admin/contacts", { headers: { 'X-Admin-Token': token } });
      if (res.ok) setContacts(await res.json());
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  useEffect(() => { if (isReady) fetchContacts(); }, [isReady]);

  const handleAction = async (contactId: number, status: string) => {
    const token = getAdminToken();
    if (!token) return;
    try {
      const res = await fetch("/api/admin/contacts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "X-Admin-Token": token },
        body: JSON.stringify({ id: contactId, status })
      });
      if (res.ok) { setContacts((prev) => prev.map((c) => c.id === contactId ? { ...c, status } : c)); success(status === "resolved" ? "対応済みにしました" : "却下しました"); }
      else showError("処理に失敗しました");
    } catch { showError("処理に失敗しました"); }
  };

  const handleDelete = async (contactId: number) => {
    const token = getAdminToken();
    if (!token) return;
    if (!confirm('このお問い合わせを削除しますか？')) return;
    try {
      const res = await fetch(`/api/admin/contacts?id=${contactId}`, { method: 'DELETE', headers: { 'X-Admin-Token': token } });
      if (res.ok) { success('削除しました'); setContacts((prev) => prev.filter((c) => c.id !== contactId)); }
      else showError('削除に失敗しました');
    } catch { showError('削除に失敗しました'); }
  };

  const getCategoryLabel = (cat: string) => {
    const labels: Record<string, string> = { bug: 'バグ報告', feature: '機能要望', account: 'アカウント', abuse: '不正利用' };
    return labels[cat] || 'その他';
  };

  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold flex items-center gap-2 mb-4">
        <Mail className="h-5 w-5 text-blue-400" />
        お問い合わせ管理
      </h2>
      
      {loading ? (
        <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : contacts.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">お問い合わせがありません</div>
      ) : (
        <div className="space-y-3">
          {contacts.map((contact) => (
            <div key={contact.id} className="p-4 bg-secondary/30 rounded-lg border border-border">
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 text-xs rounded-full ${contact.status === 'resolved' ? 'bg-green-500/20 text-green-400' : contact.status === 'dismissed' ? 'bg-gray-500/20 text-gray-400' : 'bg-yellow-500/20 text-yellow-400'}`}>
                    {contact.status === 'resolved' ? '対応済み' : contact.status === 'dismissed' ? '却下' : '未対応'}
                  </span>
                  <span className={`px-2 py-0.5 text-xs rounded-full ${contact.category === 'bug' ? 'bg-red-500/20 text-red-400' : contact.category === 'feature' ? 'bg-blue-500/20 text-blue-400' : contact.category === 'account' ? 'bg-purple-500/20 text-purple-400' : contact.category === 'abuse' ? 'bg-orange-500/20 text-orange-400' : 'bg-gray-500/20 text-gray-400'}`}>
                    {getCategoryLabel(contact.category)}
                  </span>
                  <span className="text-xs text-muted-foreground">{parseDbDate(contact.created_at).toLocaleString('ja-JP')}</span>
                </div>
                <div className="flex items-center gap-1">
                  {contact.status === 'pending' && (
                    <>
                      <button onClick={() => handleAction(contact.id, 'resolved')} className="p-1.5 text-green-500 hover:bg-green-500/10 rounded" title="対応済み"><Check className="h-4 w-4" /></button>
                      <button onClick={() => handleAction(contact.id, 'dismissed')} className="p-1.5 text-gray-500 hover:bg-gray-500/10 rounded" title="却下"><X className="h-4 w-4" /></button>
                    </>
                  )}
                  <button onClick={() => handleDelete(contact.id)} className="p-1.5 text-red-500 hover:bg-red-500/10 rounded" title="削除"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              <div className="text-sm text-muted-foreground mb-1">{contact.email}</div>
              <div className="font-medium mb-2">{contact.subject}</div>
              <p className="text-sm text-foreground whitespace-pre-wrap bg-secondary/50 p-3 rounded">{contact.message}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
