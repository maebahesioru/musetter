"use client";

import { useState, useEffect } from "react";
import { Loader2, Trash2, FolderOpen, Image, RefreshCw, HardDrive } from "lucide-react";

interface FileInfo {
  name: string;
  path: string;
  type: string;
  size: number;
  sizeFormatted: string;
  createdAt: string;
  url: string;
}

interface FileStats {
  totalFiles: number;
  totalSize: number;
  totalSizeFormatted: string;
  byType: Record<string, number>;
}

export function FilesTab() {
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [stats, setStats] = useState<FileStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<"all" | "avatar" | "header" | "post" | "message" | "list" | "ad">("all");
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());

  const getAdminToken = () => localStorage.getItem("adminToken");

  const fetchFiles = async () => {
    const token = getAdminToken();
    if (!token) return;
    setLoading(true);

    try {
      const res = await fetch(`/api/admin/files?type=${filter}`, {
        headers: { "X-Admin-Token": token },
      });
      if (res.ok) {
        const data = await res.json();
        setFiles(data.files);
        setStats(data.stats);
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFiles();
  }, [filter]);

  const handleDelete = async (filePath: string) => {
    const token = getAdminToken();
    if (!token) return;
    if (!confirm("このファイルを削除しますか？")) return;

    try {
      const res = await fetch(`/api/admin/files?path=${encodeURIComponent(filePath)}`, {
        method: "DELETE",
        headers: { "X-Admin-Token": token },
      });
      if (res.ok) {
        setFiles((prev) => prev.filter((f) => f.path !== filePath));
        setSelectedFiles((prev) => {
          const next = new Set(prev);
          next.delete(filePath);
          return next;
        });
      } else {
        const d = await res.json().catch(() => ({}));
        alert(d.error || "ファイルの削除に失敗しました");
      }
    } catch {
      alert("ファイルの削除に失敗しました");
    }
  };

  const handleBulkDelete = async () => {
    if (selectedFiles.size === 0) return;
    if (!confirm(`${selectedFiles.size}件のファイルを削除しますか？`)) return;

    const token = getAdminToken();
    if (!token) return;

    let failed = 0;
    for (const filePath of selectedFiles) {
      try {
        const res = await fetch(`/api/admin/files?path=${encodeURIComponent(filePath)}`, {
          method: "DELETE",
          headers: { "X-Admin-Token": token },
        });
        if (!res.ok) failed++;
      } catch {
        failed++;
      }
    }

    setSelectedFiles(new Set());
    fetchFiles();
    if (failed > 0) alert(`${failed}件のファイル削除に失敗しました`);
  };

  const toggleSelect = (path: string) => {
    setSelectedFiles((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const selectAll = () => {
    if (selectedFiles.size === files.length) {
      setSelectedFiles(new Set());
    } else {
      setSelectedFiles(new Set(files.map((f) => f.path)));
    }
  };

  const getTypeColor = (type: string) => {
    switch (type) {
      case "avatar": return "bg-blue-500/20 text-blue-400";
      case "header": return "bg-purple-500/20 text-purple-400";
      case "post": return "bg-green-500/20 text-green-400";
      case "message": return "bg-yellow-500/20 text-yellow-400";
      case "list": return "bg-pink-500/20 text-pink-400";
      case "ad": return "bg-orange-500/20 text-orange-400";
      default: return "bg-gray-500/20 text-gray-400";
    }
  };

  return (
    <div className="p-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <FolderOpen className="h-5 w-5 text-yellow-400" />
          ファイル管理
        </h2>
        <button onClick={fetchFiles} className="p-2 hover:bg-secondary rounded-lg" title="更新">
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {/* 統計 */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          <div className="p-3 bg-secondary/30 rounded-lg border border-border">
            <div className="flex items-center gap-2 text-muted-foreground text-sm">
              <HardDrive className="h-4 w-4" />
              合計サイズ
            </div>
            <div className="text-xl font-bold">{stats.totalSizeFormatted}</div>
          </div>
          <div className="p-3 bg-secondary/30 rounded-lg border border-border">
            <div className="text-muted-foreground text-sm">アバター</div>
            <div className="text-xl font-bold text-blue-400">{stats.byType.avatar ?? 0}</div>
          </div>
          <div className="p-3 bg-secondary/30 rounded-lg border border-border">
            <div className="text-muted-foreground text-sm">ヘッダー</div>
            <div className="text-xl font-bold text-purple-400">{stats.byType.header ?? 0}</div>
          </div>
          <div className="p-3 bg-secondary/30 rounded-lg border border-border">
            <div className="text-muted-foreground text-sm">投稿画像</div>
            <div className="text-xl font-bold text-green-400">{stats.byType.post ?? 0}</div>
          </div>
          <div className="p-3 bg-secondary/30 rounded-lg border border-border">
            <div className="text-muted-foreground text-sm">メッセージ</div>
            <div className="text-xl font-bold text-yellow-400">{stats.byType.message ?? 0}</div>
          </div>
          <div className="p-3 bg-secondary/30 rounded-lg border border-border">
            <div className="text-muted-foreground text-sm">リスト</div>
            <div className="text-xl font-bold text-pink-400">{stats.byType.list ?? 0}</div>
          </div>
          <div className="p-3 bg-secondary/30 rounded-lg border border-border">
            <div className="text-muted-foreground text-sm">広告</div>
            <div className="text-xl font-bold text-orange-400">{stats.byType.ad ?? 0}</div>
          </div>
        </div>
      )}

      {/* フィルター */}
      <div className="flex items-center gap-2 mb-4">
        {(["all", "avatar", "header", "post", "message", "list", "ad"] as const).map((type) => (
          <button
            key={type}
            onClick={() => setFilter(type)}
            className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${
              filter === type
                ? "bg-primary text-primary-foreground"
                : "bg-secondary/50 hover:bg-secondary"
            }`}
          >
            {type === "all" ? "すべて" : type === "avatar" ? "アバター" : type === "header" ? "ヘッダー" : type === "post" ? "投稿" : type === "message" ? "メッセージ" : type === "list" ? "リスト" : "広告"}
          </button>
        ))}

        {selectedFiles.size > 0 && (
          <button
            onClick={handleBulkDelete}
            className="ml-auto flex items-center gap-1 px-3 py-1.5 bg-red-500 text-white rounded-lg hover:bg-red-600 text-sm"
          >
            <Trash2 className="h-3 w-3" />
            {selectedFiles.size}件削除
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : files.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">ファイルがありません</div>
      ) : (
        <>
          <div className="mb-2 flex items-center gap-2">
            <input
              type="checkbox"
              checked={selectedFiles.size === files.length && files.length > 0}
              onChange={selectAll}
              className="rounded"
              id="select-all"
            />
            <label htmlFor="select-all" className="text-sm text-muted-foreground">
              すべて選択 ({files.length}件)
            </label>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {files.map((file) => (
              <div
                key={file.path}
                className={`relative group rounded-lg border overflow-hidden ${
                  selectedFiles.has(file.path) ? "border-primary" : "border-border"
                }`}
              >
                <div className="absolute top-2 left-2 z-10">
                  <input
                    type="checkbox"
                    checked={selectedFiles.has(file.path)}
                    onChange={() => toggleSelect(file.path)}
                    className="rounded"
                    title={`${file.name}を選択`}
                  />
                </div>

                <div className="aspect-square bg-secondary/50 flex items-center justify-center">
                  {file.name.match(/\.(jpg|jpeg|png|gif|webp)$/i) ? (
                    <img
                      src={file.url}
                      alt={file.name}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <Image className="h-8 w-8 text-muted-foreground" />
                  )}
                </div>

                <div className="p-2">
                  <div className="flex items-center gap-1 mb-1">
                    <span className={`px-1.5 py-0.5 text-xs rounded ${getTypeColor(file.type)}`}>
                      {file.type}
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground truncate" title={file.name}>
                    {file.name}
                  </div>
                  <div className="text-xs text-muted-foreground">{file.sizeFormatted}</div>
                </div>

                <button
                  onClick={() => handleDelete(file.path)}
                  className="absolute top-2 right-2 p-1.5 bg-red-500 text-white rounded opacity-0 group-hover:opacity-100 transition-opacity"
                  title="削除"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
