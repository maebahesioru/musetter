"use client";

import { useState, useEffect } from "react";
import { Loader2, Trash2, History, RefreshCw } from "lucide-react";
import { parseDbDate } from "@/lib/utils/date";

interface ActivityLog {
  id: number;
  action: string;
  target_type: string | null;
  target_id: number | null;
  details: string | null;
  admin_id: string;
  created_at: string;
}

export function ActivityLogsTab() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [cleanupDays, setCleanupDays] = useState("30");

  const getAdminToken = () => localStorage.getItem("adminToken");

  const fetchLogs = async () => {
    const token = getAdminToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch("/api/admin/activity-logs", {
        headers: { "X-Admin-Token": token },
      });
      if (res.ok) setLogs(await res.json());
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const handleCleanup = async () => {
    const token = getAdminToken();
    if (!token) return;
    if (!confirm(`${cleanupDays}日以前のログを削除しますか？`)) return;

    try {
      const res = await fetch(`/api/admin/activity-logs?days=${cleanupDays}`, {
        method: "DELETE",
        headers: { "X-Admin-Token": token },
      });
      if (res.ok) {
        fetchLogs();
      } else {
        const d = await res.json().catch(() => ({}));
        alert(d.error || "ログの削除に失敗しました");
      }
    } catch {
      alert("ログの削除に失敗しました");
    }
  };

  const getActionColor = (action: string) => {
    if (action.includes("DELETE") || action.includes("BAN") || action.includes("CONFISCATE"))
      return "text-red-400";
    if (action.includes("CREATE") || action.includes("GRANT")) return "text-green-400";
    if (action.includes("UPDATE") || action.includes("RESOLVE")) return "text-blue-400";
    return "text-gray-400";
  };

  return (
    <div className="p-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <History className="h-5 w-5 text-purple-400" />
          アクティビティログ
        </h2>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchLogs}
            className="p-2 hover:bg-secondary rounded-lg"
            title="更新"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <input
            type="number"
            value={cleanupDays}
            onChange={(e) => setCleanupDays(e.target.value)}
            className="w-16 px-2 py-1 bg-secondary rounded border border-border text-sm"
            min="1"
            title="日数"
          />
          <span className="text-sm text-muted-foreground">日以前を</span>
          <button
            onClick={handleCleanup}
            className="flex items-center gap-1 px-3 py-1.5 bg-red-500/10 text-red-500 rounded-lg hover:bg-red-500/20 text-sm"
          >
            <Trash2 className="h-3 w-3" />
            削除
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : logs.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          ログがありません
        </div>
      ) : (
        <div className="space-y-2">
          {logs.map((log) => (
            <div
              key={log.id}
              className="p-3 bg-secondary/30 rounded-lg border border-border"
            >
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`font-mono text-sm ${getActionColor(log.action)}`}>
                      {log.action}
                    </span>
                    {log.target_type && (
                      <span className="px-2 py-0.5 text-xs bg-secondary rounded">
                        {log.target_type}
                        {log.target_id && ` #${log.target_id}`}
                      </span>
                    )}
                  </div>
                  {log.details && (
                    <p className="text-sm text-muted-foreground">{log.details}</p>
                  )}
                </div>
                <span className="text-xs text-muted-foreground whitespace-nowrap">
                  {parseDbDate(log.created_at).toLocaleString("ja-JP")}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
