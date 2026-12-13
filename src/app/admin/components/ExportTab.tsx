"use client";

import { useState } from "react";
import { Loader2, Download, FileJson, FileSpreadsheet, Users, FileText, Flag, Coins, Mail } from "lucide-react";

const EXPORT_TYPES = [
  { id: "users", label: "ユーザー", icon: Users, description: "全ユーザーデータ" },
  { id: "posts", label: "投稿", icon: FileText, description: "投稿データ（最大10,000件）" },
  { id: "reports", label: "報告", icon: Flag, description: "報告データ" },
  { id: "transactions", label: "取引履歴", icon: Coins, description: "コイン取引履歴" },
  { id: "contacts", label: "お問い合わせ", icon: Mail, description: "お問い合わせデータ" },
];

export function ExportTab() {
  const [selectedType, setSelectedType] = useState("users");
  const [format, setFormat] = useState<"json" | "csv">("json");
  const [loading, setLoading] = useState(false);
  const [previewData, setPreviewData] = useState<{ count: number; data: Record<string, unknown>[] } | null>(null);

  const getAdminToken = () => localStorage.getItem("adminToken");

  const handlePreview = async () => {
    const token = getAdminToken();
    if (!token) return;
    setLoading(true);
    setPreviewData(null);

    try {
      const res = await fetch(`/api/admin/export?type=${selectedType}&format=json`, {
        headers: { "X-Admin-Token": token },
      });
      if (res.ok) {
        const data = await res.json();
        setPreviewData({ count: data.count, data: data.data.slice(0, 5) });
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    const token = getAdminToken();
    if (!token) return;
    setLoading(true);

    try {
      const res = await fetch(`/api/admin/export?type=${selectedType}&format=${format}`, {
        headers: { "X-Admin-Token": token },
      });

      if (res.ok) {
        if (format === "csv") {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `${selectedType}_export_${new Date().toISOString().split("T")[0]}.csv`;
          a.click();
          URL.revokeObjectURL(url);
        } else {
          const data = await res.json();
          const blob = new Blob([JSON.stringify(data.data, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = data.filename;
          a.click();
          URL.revokeObjectURL(url);
        }
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold flex items-center gap-2 mb-4">
        <Download className="h-5 w-5 text-green-400" />
        データエクスポート
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
        {/* エクスポートタイプ選択 */}
        <div className="space-y-2">
          <label className="text-sm font-medium">エクスポート対象</label>
          {EXPORT_TYPES.map((type) => (
            <button
              key={type.id}
              onClick={() => { setSelectedType(type.id); setPreviewData(null); }}
              className={`w-full flex items-center gap-3 p-3 rounded-lg border transition-colors ${
                selectedType === type.id
                  ? "bg-primary/10 border-primary"
                  : "bg-secondary/30 border-border hover:bg-secondary/50"
              }`}
            >
              <type.icon className="h-5 w-5" />
              <div className="text-left">
                <div className="font-medium">{type.label}</div>
                <div className="text-xs text-muted-foreground">{type.description}</div>
              </div>
            </button>
          ))}
        </div>

        {/* フォーマット選択とアクション */}
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-2 block">フォーマット</label>
            <div className="flex gap-2">
              <button
                onClick={() => setFormat("json")}
                className={`flex-1 flex items-center justify-center gap-2 p-3 rounded-lg border transition-colors ${
                  format === "json"
                    ? "bg-primary/10 border-primary"
                    : "bg-secondary/30 border-border hover:bg-secondary/50"
                }`}
              >
                <FileJson className="h-5 w-5" />
                JSON
              </button>
              <button
                onClick={() => setFormat("csv")}
                className={`flex-1 flex items-center justify-center gap-2 p-3 rounded-lg border transition-colors ${
                  format === "csv"
                    ? "bg-primary/10 border-primary"
                    : "bg-secondary/30 border-border hover:bg-secondary/50"
                }`}
              >
                <FileSpreadsheet className="h-5 w-5" />
                CSV
              </button>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              onClick={handlePreview}
              disabled={loading}
              className="flex-1 py-3 bg-secondary rounded-lg hover:bg-secondary/80 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              プレビュー
            </button>
            <button
              onClick={handleDownload}
              disabled={loading}
              className="flex-1 py-3 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              ダウンロード
            </button>
          </div>

          {/* プレビュー */}
          {previewData && (
            <div className="p-4 bg-secondary/30 rounded-lg border border-border">
              <div className="text-sm font-medium mb-2">
                プレビュー（{previewData.count}件中5件）
              </div>
              <pre className="text-xs overflow-auto max-h-64 bg-black/20 p-2 rounded">
                {JSON.stringify(previewData.data, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
