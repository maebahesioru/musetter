"use client";

import { useState, useEffect } from "react";
import { Settings, Loader2 } from "lucide-react";
import { useToast } from "@/components/common/Toast";
import { useAdmin } from "../context";

interface SystemSettings {
  maintenance_mode: string;
  registration_enabled: string;
  max_post_length: string;
  announcement: string;
  announcement_type: string;
}

export default function SettingsPage() {
  const { getAdminToken, isReady } = useAdmin();
  const { success, error: showError } = useToast();
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchSettings = async () => {
    const token = getAdminToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch("/api/admin/settings", { headers: { 'X-Admin-Token': token } });
      if (res.ok) setSettings(await res.json());
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  useEffect(() => { if (isReady) fetchSettings(); }, [isReady]);

  const handleSave = async () => {
    const token = getAdminToken();
    if (!token || !settings) return;
    setLoading(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token },
        body: JSON.stringify(settings)
      });
      if (res.ok) success('設定を保存しました');
      else showError('保存に失敗しました');
    } catch { showError('保存に失敗しました'); } finally { setLoading(false); }
  };

  if (loading || !settings) {
    return <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold flex items-center gap-2 mb-4">
        <Settings className="h-5 w-5 text-gray-400" />
        システム設定
      </h2>
      
      <div className="space-y-4">
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <div className="flex items-center justify-between mb-2">
            <div>
              <div className="font-medium">メンテナンスモード</div>
              <div className="text-sm text-muted-foreground">有効にするとユーザーはサイトにアクセスできなくなります</div>
            </div>
            <button onClick={() => setSettings({ ...settings, maintenance_mode: settings.maintenance_mode === "true" ? "false" : "true" })}
              className={`w-12 h-6 rounded-full transition-colors ${settings.maintenance_mode === "true" ? 'bg-red-500' : 'bg-gray-500'}`} title="メンテナンスモード切替">
              <div className={`w-5 h-5 bg-white rounded-full transition-transform ${settings.maintenance_mode === "true" ? 'translate-x-6' : 'translate-x-0.5'}`} />
            </button>
          </div>
        </div>
        
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <div className="flex items-center justify-between mb-2">
            <div>
              <div className="font-medium">新規登録</div>
              <div className="text-sm text-muted-foreground">無効にすると新規ユーザー登録ができなくなります</div>
            </div>
            <button onClick={() => setSettings({ ...settings, registration_enabled: settings.registration_enabled === "true" ? "false" : "true" })}
              className={`w-12 h-6 rounded-full transition-colors ${settings.registration_enabled === "true" ? 'bg-green-500' : 'bg-gray-500'}`} title="新規登録切替">
              <div className={`w-5 h-5 bg-white rounded-full transition-transform ${settings.registration_enabled === "true" ? 'translate-x-6' : 'translate-x-0.5'}`} />
            </button>
          </div>
        </div>
        
        <div className="p-4 bg-secondary/30 rounded-lg border border-border">
          <label className="font-medium mb-2 block" htmlFor="max-post-length">最大投稿文字数</label>
          <input id="max-post-length" type="number" value={settings.max_post_length}
            onChange={(e) => setSettings({ ...settings, max_post_length: e.target.value })}
            className="w-full px-3 py-2 bg-secondary rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary" min="1" max="10000" />
        </div>
        
        <button onClick={handleSave} disabled={loading}
          className="w-full py-3 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 disabled:opacity-50">
          {loading ? <Loader2 className="h-5 w-5 animate-spin mx-auto" /> : '設定を保存'}
        </button>
      </div>
    </div>
  );
}
