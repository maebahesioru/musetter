"use client";

import { useState, useEffect } from "react";
import { ArrowLeft, Monitor, Smartphone, Globe, CheckCircle, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";
import { parseDbDate } from "@/lib/utils/date";

interface LoginEntry {
  id: number;
  ip_address: string | null;
  user_agent: string | null;
  device_info: string | null;
  location: string | null;
  success: number;
  created_at: string;
}

export default function LoginHistoryPage() {
  const router = useRouter();
  const [history, setHistory] = useState<LoginEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchHistory = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/auth/login-history?userId=${userId}`);
        if (res.ok) {
          const data = await res.json();
          setHistory(data);
        }
      } catch (error) {
        console.error("Failed to fetch login history:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchHistory();
  }, []);

  const getDeviceIcon = (userAgent: string | null) => {
    if (!userAgent) return <Globe className="h-5 w-5" />;
    const ua = userAgent.toLowerCase();
    if (ua.includes("mobile") || ua.includes("android") || ua.includes("iphone")) {
      return <Smartphone className="h-5 w-5" />;
    }
    return <Monitor className="h-5 w-5" />;
  };

  const getDeviceName = (userAgent: string | null) => {
    if (!userAgent) return "不明なデバイス";
    const ua = userAgent.toLowerCase();
    if (ua.includes("windows")) return "Windows PC";
    if (ua.includes("macintosh") || ua.includes("mac os")) return "Mac";
    if (ua.includes("iphone")) return "iPhone";
    if (ua.includes("ipad")) return "iPad";
    if (ua.includes("android")) return "Android";
    if (ua.includes("linux")) return "Linux";
    return "不明なデバイス";
  };

  const getBrowserName = (userAgent: string | null) => {
    if (!userAgent) return "";
    const ua = userAgent.toLowerCase();
    if (ua.includes("chrome") && !ua.includes("edg")) return "Chrome";
    if (ua.includes("firefox")) return "Firefox";
    if (ua.includes("safari") && !ua.includes("chrome")) return "Safari";
    if (ua.includes("edg")) return "Edge";
    if (ua.includes("opera")) return "Opera";
    return "";
  };

  return (
    <div className="flex-1 border-r border-border max-w-[550px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-4 px-4 py-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="p-2 -ml-2 hover:bg-secondary rounded-full transition-colors"
            aria-label="戻る"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h2 className="text-xl font-bold">ログイン履歴</h2>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-muted-foreground">読み込み中...</div>
      ) : history.length === 0 ? (
        <div className="p-8 text-center text-muted-foreground">
          ログイン履歴がありません
        </div>
      ) : (
        <div className="divide-y divide-border">
          {history.map((entry) => (
            <div key={entry.id} className="px-4 py-4">
              <div className="flex items-start gap-4">
                <div className="p-2 rounded-full bg-secondary">
                  {getDeviceIcon(entry.user_agent)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">
                      {getDeviceName(entry.user_agent)}
                    </span>
                    {getBrowserName(entry.user_agent) && (
                      <span className="text-sm text-muted-foreground">
                        ({getBrowserName(entry.user_agent)})
                      </span>
                    )}
                    {entry.success === 1 ? (
                      <CheckCircle className="h-4 w-4 text-green-500" />
                    ) : (
                      <XCircle className="h-4 w-4 text-red-500" />
                    )}
                  </div>
                  <div className="text-sm text-muted-foreground mt-1">
                    {entry.ip_address && <span>{entry.ip_address}</span>}
                    {entry.location && <span> · {entry.location}</span>}
                  </div>
                  <div className="text-xs text-muted-foreground mt-1" suppressHydrationWarning>
                    {formatDistanceToNow(parseDbDate(entry.created_at), { locale: ja, addSuffix: true })}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="p-4 border-t border-border">
        <p className="text-sm text-muted-foreground">
          不審なログインを発見した場合は、すぐにパスワードを変更してください。
        </p>
      </div>
    </div>
  );
}
