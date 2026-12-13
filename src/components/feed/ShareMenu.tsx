"use client";

import { useEffect, useRef, useState } from "react";
import { Link2, Upload, Mail, FolderPlus, Search, X } from "lucide-react";
import { authHeaders } from "@/lib/apiAuth";
import { copyToClipboard } from "@/lib/clipboard";

interface ShareMenuProps {
  isOpen: boolean;
  onClose: () => void;
  postId: number;
  postContent: string;
  /** 共有URLのパス。省略時は /post/<postId> */
  sharePath?: string;
  /** ブックマークフォルダ操作を出すか（コメントでは非対応） */
  bookmarkFolderEnabled?: boolean;
  position?: "top" | "bottom";
}

interface SearchUser {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

interface BookmarkFolder {
  id: number;
  name: string;
  bookmark_count: number;
}

export function ShareMenu({ isOpen, onClose, postId, postContent, sharePath, bookmarkFolderEnabled = true, position = "bottom" }: ShareMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"dm" | "folder" | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchUser[]>([]);
  const [folders, setFolders] = useState<BookmarkFolder[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const siteUrl = typeof window !== "undefined" ? window.location.origin : "https://sikotter.com";
  const postUrl = `${siteUrl}${sharePath ?? `/post/${postId}`}`;

  // 共有用のテキスト（最初の50文字 + ...）
  const shareText = postContent.length > 50
    ? `${postContent.slice(0, 50)}...`
    : postContent;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onClose]);

  // ユーザー検索（デバウンス）
  useEffect(() => {
    if (mode !== "dm") return;
    const q = query.trim();
    if (!q) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/users/search?q=${encodeURIComponent(q)}&limit=8`, { headers: authHeaders() });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setResults(Array.isArray(data) ? data : []);
        }
      } catch (e) {
        console.error("Failed to search users:", e);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mode, query]);

  // フォルダ一覧
  useEffect(() => {
    if (mode !== "folder") return;
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    (async () => {
      try {
        const res = await fetch(`/api/bookmarks/folders?userId=${userId}`, { headers: authHeaders() });
        if (res.ok) {
          const data = await res.json();
          setFolders(Array.isArray(data) ? data : []);
        }
      } catch (e) {
        console.error("Failed to fetch folders:", e);
      }
    })();
  }, [mode]);

  if (!isOpen && mode === null) return null;

  const closeModal = () => {
    setMode(null);
    setQuery("");
    setResults([]);
    setError("");
  };

  const handleCopyLink = async () => {
    const ok = await copyToClipboard(postUrl);
    if (ok) {
      alert("リンクをコピーしました");
      onClose();
    } else {
      alert("コピーに失敗しました");
    }
  };

  const handleShareOther = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Sikotterのポスト",
          text: shareText,
          url: postUrl,
        });
        onClose();
      } catch {
        // ユーザーがキャンセルした場合
      }
    } else {
      alert("この機能はお使いのブラウザでサポートされていません");
    }
  };

  const handleShareX = () => {
    const text = encodeURIComponent(`${shareText}\n${postUrl}`);
    window.open(`https://twitter.com/intent/tweet?text=${text}`, "_blank");
    onClose();
  };

  const handleShareBluesky = () => {
    const text = encodeURIComponent(`${shareText}\n${postUrl}`);
    window.open(`https://bsky.app/intent/compose?text=${text}`, "_blank");
    onClose();
  };

  const handleDM = () => {
    setMode("dm");
    setQuery("");
    setResults([]);
    setError("");
    onClose();
  };

  const handleBookmarkFolder = () => {
    setMode("folder");
    setError("");
    onClose();
  };

  const sendDM = async (user: SearchUser) => {
    const userId = localStorage.getItem("userId");
    if (!userId) {
      setError("ログインが必要です");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const convRes = await fetch("/api/messages", {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ userId: parseInt(userId), participantId: user.id }),
      });
      const convData = await convRes.json().catch(() => ({}));
      if (!convRes.ok) {
        setError(convData.error || "会話の作成に失敗しました");
        return;
      }
      const conversationId = convData.conversationId || convData.id;
      const sendRes = await fetch(`/api/messages/${conversationId}`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ userId: parseInt(userId), content: postUrl }),
      });
      const sendData = await sendRes.json().catch(() => ({}));
      if (!sendRes.ok) {
        setError(sendData.error || "メッセージの送信に失敗しました");
        return;
      }
      closeModal();
      alert(`${user.display_name} さんにポストを送信しました`);
    } catch (e) {
      console.error("Failed to send DM:", e);
      setError("メッセージの送信に失敗しました");
    } finally {
      setBusy(false);
    }
  };

  const addToFolder = async (folderId: number | null) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/posts/${postId}/bookmark/folder`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ folderId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "フォルダへの追加に失敗しました");
        return;
      }
      closeModal();
      alert(folderId === null ? "フォルダから外しました" : "フォルダに追加しました");
    } catch (e) {
      console.error("Failed to add bookmark to folder:", e);
      setError("フォルダへの追加に失敗しました");
    } finally {
      setBusy(false);
    }
  };

  const positionClass = position === "top"
    ? "bottom-full mb-1"
    : "top-full mt-1";

  return (
    <>
      {isOpen && (
        <div
          ref={menuRef}
          className={`absolute right-0 ${positionClass} rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap min-w-[280px] dropdown-menu`}
        >
          <button
            type="button"
            onClick={handleCopyLink}
            className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
          >
            <Link2 className="h-5 w-5 flex-shrink-0" />
            リンクをコピー
          </button>
          <button
            type="button"
            onClick={handleShareOther}
            className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
          >
            <Upload className="h-5 w-5 flex-shrink-0" />
            その他の方法でポストを共有...
          </button>
          <button
            type="button"
            onClick={handleShareX}
            className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
          >
            <svg className="h-5 w-5 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
            Xで共有
          </button>
          <button
            type="button"
            onClick={handleShareBluesky}
            className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
          >
            <svg className="h-5 w-5 flex-shrink-0" viewBox="0 0 600 530" fill="currentColor">
              <path d="m135.72 44.03c66.496 49.921 138.02 151.14 164.28 205.46 26.262-54.316 97.782-155.54 164.28-205.46 47.98-36.021 125.72-63.892 125.72 24.795 0 17.712-10.155 148.79-16.111 170.07-20.703 73.984-96.144 92.854-163.25 81.433 117.3 19.964 147.1 73.86 82.6 147.5-49.6 56.7-124.9 27.1-160.8-14.4-35.9 41.5-111.2 71.1-160.8 14.4-64.5-73.6-34.7-127.5 82.6-147.5-67.1 11.4-142.5-7.4-163.25-81.433-5.956-21.282-16.111-152.36-16.111-170.07 0-88.687 77.742-60.816 125.72-24.795z" />
            </svg>
            Blueskyで共有
          </button>
          <button
            type="button"
            onClick={handleDM}
            className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
          >
            <Mail className="h-5 w-5 flex-shrink-0" />
            ダイレクトメッセージで送信
          </button>
          {bookmarkFolderEnabled && (
            <button
              type="button"
              onClick={handleBookmarkFolder}
              className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
            >
              <FolderPlus className="h-5 w-5 flex-shrink-0" />
              ブックマークフォルダに追加
            </button>
          )}
        </div>
      )}

      {mode === "dm" && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50" onClick={closeModal}>
          <div className="bg-background rounded-2xl w-full max-w-md mx-4 p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold">ダイレクトメッセージで送信</h2>
              <button type="button" onClick={closeModal} className="p-1 rounded-full hover:bg-secondary" aria-label="閉じる"><X className="h-5 w-5" /></button>
            </div>
            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ユーザーを検索"
                className="w-full bg-secondary rounded-full py-2 pl-9 pr-4 text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                autoFocus
              />
            </div>
            {error && <p className="text-sm text-red-500 mb-2">{error}</p>}
            <div className="max-h-64 overflow-y-auto">
              {results.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => sendDM(user)}
                  disabled={busy}
                  className="flex items-center gap-3 w-full px-2 py-2 rounded-lg hover:bg-secondary/60 disabled:opacity-50 text-left"
                >
                  {user.avatar_url ? (
                    <img src={user.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
                  ) : (
                    <div className="h-9 w-9 rounded-full bg-secondary" />
                  )}
                  <div className="min-w-0">
                    <p className="font-bold truncate">{user.display_name}</p>
                    <p className="text-sm text-muted-foreground truncate">@{user.username}</p>
                  </div>
                </button>
              ))}
              {query.trim() && results.length === 0 && (
                <p className="text-sm text-muted-foreground px-2 py-3">ユーザーが見つかりません</p>
              )}
            </div>
          </div>
        </div>
      )}

      {mode === "folder" && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50" onClick={closeModal}>
          <div className="bg-background rounded-2xl w-full max-w-md mx-4 p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold">ブックマークフォルダに追加</h2>
              <button type="button" onClick={closeModal} className="p-1 rounded-full hover:bg-secondary" aria-label="閉じる"><X className="h-5 w-5" /></button>
            </div>
            {error && <p className="text-sm text-red-500 mb-2">{error}</p>}
            <div className="max-h-64 overflow-y-auto">
              {folders.length === 0 && (
                <p className="text-sm text-muted-foreground px-2 py-3">フォルダがありません。ブックマークページで作成できます。</p>
              )}
              {folders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => addToFolder(folder.id)}
                  disabled={busy}
                  className="flex items-center justify-between gap-3 w-full px-3 py-2 rounded-lg hover:bg-secondary/60 disabled:opacity-50 text-left"
                >
                  <span className="font-bold truncate">{folder.name}</span>
                  <span className="text-xs text-muted-foreground">{folder.bookmark_count}</span>
                </button>
              ))}
              {folders.length > 0 && (
                <button
                  type="button"
                  onClick={() => addToFolder(null)}
                  disabled={busy}
                  className="flex items-center gap-2 w-full px-3 py-2 rounded-lg hover:bg-secondary/60 disabled:opacity-50 text-left text-muted-foreground"
                >
                  フォルダから外す
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
