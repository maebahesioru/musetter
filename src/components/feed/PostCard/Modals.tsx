"use client";

import { useState, useEffect } from "react";
import { useMaxPostLength } from "@/lib/hooks/useMaxPostLength";
import { copyToClipboard } from "@/lib/clipboard";

// アナリティクスモーダル
export function AnalyticsModal({ postId, onClose }: { postId: number; onClose: () => void }) {
  const [analytics, setAnalytics] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchAnalytics = async () => {
      try {
        const res = await fetch(`/api/posts/${postId}/analytics`);
        if (res.ok) {
          const data = await res.json();
          setAnalytics(data.analytics);
        }
      } catch (e) {
        console.error("Analytics fetch error:", e);
      } finally {
        setLoading(false);
      }
    };
    fetchAnalytics();
  }, [postId]);

  return (
    <div
      className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center"
      onClick={(e) => { e.stopPropagation(); onClose(); }}
    >
      <div className="rounded-2xl w-full max-w-md p-6 dropdown-menu" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-xl font-bold mb-4">ポストのアナリティクス</h2>
        {loading ? (
          <p className="text-muted-foreground">読み込み中...</p>
        ) : analytics ? (
          <div className="space-y-3">
            <AnalyticsRow label="インプレッション" value={analytics.impressions as number} />
            <AnalyticsRow label="エンゲージメント" value={analytics.engagements as number} />
            <AnalyticsRow label="エンゲージメント率" value={analytics.engagementRate as string} />
            <AnalyticsRow label="いいね" value={analytics.likes as number} />
            <AnalyticsRow label="返信" value={analytics.replies as number} />
            <AnalyticsRow label="リポスト" value={analytics.reposts as number} />
            <AnalyticsRow label="ブックマーク" value={analytics.bookmarks as number} />
          </div>
        ) : (
          <p className="text-muted-foreground">データを取得できませんでした</p>
        )}
        <button type="button" onClick={onClose} className="mt-4 w-full py-2 rounded-full border border-border hover:bg-secondary/50 font-bold">
          閉じる
        </button>
      </div>
    </div>
  );
}

function AnalyticsRow({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-bold">{typeof value === "number" ? value.toLocaleString() : value}</span>
    </div>
  );
}

// 埋め込みモーダル
export function EmbedModal({ postId, content, onClose }: { postId: number; content: string; onClose: () => void }) {
  const siteUrl = typeof window !== "undefined" ? window.location.origin : "https://musetter.com";
  const escapeHtml = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const embedCode = `<blockquote class="musetter-embed" data-post-id="${postId}">
  <p>${escapeHtml(content.slice(0, 100))}${content.length > 100 ? "..." : ""}</p>
  <a href="${siteUrl}/post/${postId}">View on Musetter</a>
</blockquote>
<script async src="${siteUrl}/embed.js"></script>`;

  const handleCopy = async () => {
    const ok = await copyToClipboard(embedCode);
    alert(ok ? "埋め込みコードをコピーしました" : "コピーに失敗しました");
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center"
      onClick={(e) => { e.stopPropagation(); onClose(); }}
    >
      <div className="rounded-2xl w-full max-w-lg p-6 dropdown-menu" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-xl font-bold mb-4">ポストを埋め込む</h2>
        <p className="text-sm text-muted-foreground mb-3">以下のコードをコピーしてウェブサイトに貼り付けてください</p>
        <textarea
          readOnly
          value={embedCode}
          aria-label="埋め込みコード"
          className="w-full h-32 p-3 rounded-lg border border-border bg-secondary text-sm font-mono resize-none"
        />
        <div className="flex gap-2 mt-4">
          <button type="button" onClick={handleCopy} className="flex-1 py-2 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90">
            コードをコピー
          </button>
          <button type="button" onClick={onClose} className="flex-1 py-2 rounded-full border border-border hover:bg-secondary/50 font-bold">
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

// 編集モーダル
export function EditModal({
  content,
  onClose,
  onSave,
}: {
  content: string;
  onClose: () => void;
  onSave: (newContent: string) => void;
}) {
  const [editedContent, setEditedContent] = useState(content);
  const maxPostLength = useMaxPostLength();

  return (
    <div
      className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center"
      onClick={(e) => { e.stopPropagation(); onClose(); }}
    >
      <div className="rounded-2xl w-full max-w-lg p-6 dropdown-menu" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-xl font-bold mb-4">ポストを編集</h2>
        <textarea
          value={editedContent}
          onChange={(e) => setEditedContent(e.target.value)}
          className="w-full h-32 p-3 rounded-lg border border-border bg-background text-sm resize-none outline-none focus:border-primary"
          maxLength={maxPostLength}
          aria-label="ポストの内容を編集"
          placeholder="ポストの内容"
        />
        <div className="flex justify-between items-center mt-2">
          <span className={`text-sm ${editedContent.length > maxPostLength ? "text-red-500" : "text-muted-foreground"}`}>
            {editedContent.length}/{maxPostLength}
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-full border border-border hover:bg-secondary/50 font-bold">
              キャンセル
            </button>
            <button
              type="button"
              onClick={() => onSave(editedContent)}
              disabled={!editedContent.trim() || editedContent.length > maxPostLength}
              className="px-4 py-2 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 disabled:opacity-50"
            >
              保存
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
