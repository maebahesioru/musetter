"use client";

import { CheckCircle, XCircle, Loader2 } from "lucide-react";
import { parseDbDate } from "@/lib/utils/date";

interface Report {
  id: number;
  reporter_id: number;
  reporter_username: string;
  reported_user_id: number | null;
  reported_username: string | null;
  reported_post_id: number | null;
  reported_post_content: string | null;
  reason: string;
  description: string | null;
  status: string;
  created_at: string;
}

const REASON_LABELS: Record<string, string> = {
  spam: "スパム",
  harassment: "嫌がらせ",
  hate_speech: "ヘイトスピーチ",
  violence: "暴力的なコンテンツ",
  misinformation: "誤情報",
  impersonation: "なりすまし",
  other: "その他",
};

interface ReportsTabProps {
  reports: Report[];
  loading: boolean;
  onAction: (reportId: number, action: "resolve" | "dismiss") => void;
}

export function ReportsTab({ reports, loading, onAction }: ReportsTabProps) {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (reports.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <CheckCircle className="h-12 w-12 text-green-500 mb-4" />
        <h3 className="text-xl font-bold mb-2">報告はありません</h3>
        <p className="text-muted-foreground">すべての報告が処理されました</p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-border">
      {reports.map((report) => (
        <div key={report.id} className="p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-2">
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    report.status === "pending"
                      ? "bg-yellow-500/10 text-yellow-500"
                      : report.status === "resolved"
                        ? "bg-green-500/10 text-green-500"
                        : "bg-gray-500/10 text-gray-500"
                  }`}
                >
                  {report.status === "pending"
                    ? "未処理"
                    : report.status === "resolved"
                      ? "解決済み"
                      : "却下"}
                </span>
                <span className="text-sm text-muted-foreground">
                  {REASON_LABELS[report.reason] || report.reason}
                </span>
              </div>
              <p className="text-sm mb-2">
                <span className="text-muted-foreground">報告者: </span>
                <span className="font-medium">@{report.reporter_username}</span>
              </p>
              {report.reported_username && (
                <p className="text-sm mb-2">
                  <span className="text-muted-foreground">対象ユーザー: </span>
                  <span className="font-medium">@{report.reported_username}</span>
                </p>
              )}
              {report.reported_post_content && (
                <div className="p-3 bg-secondary/50 rounded-lg mb-2">
                  <p className="text-sm line-clamp-3">{report.reported_post_content}</p>
                </div>
              )}
              {report.description && (
                <p className="text-sm text-muted-foreground">詳細: {report.description}</p>
              )}
              <p className="text-xs text-muted-foreground mt-2">
                {parseDbDate(report.created_at).toLocaleString("ja-JP")}
              </p>
            </div>
            {report.status === "pending" && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onAction(report.id, "resolve")}
                  className="p-2 rounded-full hover:bg-green-500/10 text-green-500"
                  title="解決"
                >
                  <CheckCircle className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => onAction(report.id, "dismiss")}
                  className="p-2 rounded-full hover:bg-red-500/10 text-red-500"
                  title="却下"
                >
                  <XCircle className="h-5 w-5" />
                </button>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
