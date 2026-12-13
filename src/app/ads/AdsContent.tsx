// ウォレット（ヒカマコイン）内のタブとして表示する中身。/ads はこのコンポーネントをレイアウト付きで包むだけ。
"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { ArrowLeft, Megaphone, Image as ImageIcon, Link as LinkIcon, Coins, Eye, MousePointer, Calendar, X, Video } from "lucide-react";
import { useRouter } from "next/navigation";
import { AD_CONFIG } from "@/lib/db/schema-economy";
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";
import { useAuth } from "@/lib/context/AuthContext";
import { parseDbDate } from "@/lib/utils/date";

interface Ad {
  id: number;
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  content: string;
  image_url: string | null;
  link_url: string | null;
  cost: number;
  impressions: number;
  clicks: number;
  status: string;
  starts_at: string;
  ends_at: string;
  created_at: string;
}

export function AdsContent() {
  const router = useRouter();
  const { getAuthHeaders } = useAuth();
  const [activeTab, setActiveTab] = useState<"create" | "myads">("create");
  const [content, setContent] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaType, setMediaType] = useState<"image" | "video" | null>(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [days, setDays] = useState(1);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [myAds, setMyAds] = useState<Ad[]>([]);
  const [balance, setBalance] = useState(0);
  const [loadingAds, setLoadingAds] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const cost = AD_CONFIG.COST_PER_DAY * days;

  useEffect(() => {
    const fetchData = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) return;

      // 残高取得（認証ヘッダーを使用）
      try {
        const authHeaders = getAuthHeaders();
        const res = await fetch("/api/wallet", {
          headers: authHeaders,
        });
        if (res.ok) {
          const data = await res.json();
          setBalance(data.wallet?.balance || 0);
        }
      } catch { /* ignore */ }
    };
    fetchData();
  }, [getAuthHeaders]);

  useEffect(() => {
    if (activeTab === "myads") {
      fetchMyAds();
    }
  }, [activeTab]);

  const fetchMyAds = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;

    setLoadingAds(true);
    try {
      const res = await fetch(`/api/ads?userId=${userId}&myAds=true`);
      if (res.ok) {
        const data = await res.json();
        setMyAds(data);
      }
    } catch { /* ignore */ }
    setLoadingAds(false);
  };

  // ファイルアップロード処理
  const handleFileUpload = useCallback(async (file: File) => {
    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");
    
    if (!isImage && !isVideo) {
      alert("画像または動画ファイルを選択してください");
      return;
    }

    // サイズ制限（画像: 5MB、動画: 50MB）
    const maxSize = isVideo ? 50 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxSize) {
      alert(`ファイルサイズが大きすぎます（${isVideo ? "動画: 50MB" : "画像: 5MB"}まで）`);
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("type", "post"); // アップロードタイプを指定

      // 認証ヘッダーを取得（CSRFトークンとAuthorizationを含む）
      const authHeaders = getAuthHeaders();

      const res = await fetch("/api/upload", {
        method: "POST",
        headers: authHeaders,
        body: formData,
      });

      if (res.ok) {
        const data = await res.json();
        setMediaUrl(data.url);
        setMediaType(isVideo ? "video" : "image");
      } else {
        const data = await res.json();
        alert(data.error || "アップロードに失敗しました");
      }
    } catch {
      alert("アップロードに失敗しました");
    }
    setUploading(false);
  }, [getAuthHeaders]);

  // ドラッグ&ドロップ処理
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      handleFileUpload(file);
    }
  }, [handleFileUpload]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileUpload(file);
    }
  }, [handleFileUpload]);

  const removeMedia = useCallback(() => {
    setMediaUrl("");
    setMediaType(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const userId = localStorage.getItem("userId");
    if (!userId) {
      alert("ログインしてください");
      return;
    }

    if (!content.trim()) {
      alert("広告文を入力してください");
      return;
    }

    if (balance < cost) {
      alert(`残高が不足しています（必要: ${cost}コイン、残高: ${balance}コイン）`);
      return;
    }

    if (!confirm(`${cost}コインを消費して広告を${days}日間掲載しますか？`)) {
      return;
    }

    setLoading(true);
    try {
      const authHeaders = getAuthHeaders();
      const res = await fetch("/api/ads", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({
          content: content.trim(),
          imageUrl: mediaUrl || null,
          linkUrl: linkUrl.trim() || null,
          days,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        alert(data.message);
        setContent("");
        setMediaUrl("");
        setMediaType(null);
        setLinkUrl("");
        setDays(1);
        const nextBalance = balance - cost;
        setBalance(nextBalance);
        window.dispatchEvent(new CustomEvent("wallet:updated", { detail: { balance: nextBalance } }));
        setActiveTab("myads");
        fetchMyAds();
      } else {
        alert(data.error || "広告の作成に失敗しました");
      }
    } catch {
      alert("エラーが発生しました");
    }
    setLoading(false);
  };

  const getStatusBadge = (ad: Ad) => {
    const now = new Date();
    const endsAt = parseDbDate(ad.ends_at);
    
    if (ad.status !== "active") {
      return <span className="px-2 py-0.5 text-xs rounded-full bg-gray-500/20 text-gray-400">停止中</span>;
    }
    if (endsAt < now) {
      return <span className="px-2 py-0.5 text-xs rounded-full bg-gray-500/20 text-gray-400">終了</span>;
    }
    return <span className="px-2 py-0.5 text-xs rounded-full bg-green-500/20 text-green-400">掲載中</span>;
  };

  return (
    <>

        <div className="flex border-b border-border">
          <button
            type="button"
            onClick={() => setActiveTab("create")}
            className={`flex-1 py-4 text-center font-bold transition-colors ${
              activeTab === "create" ? "text-foreground border-b-2 border-primary" : "text-muted-foreground"
            }`}
          >
            広告を作成
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("myads")}
            className={`flex-1 py-4 text-center font-bold transition-colors ${
              activeTab === "myads" ? "text-foreground border-b-2 border-primary" : "text-muted-foreground"
            }`}
          >
            マイ広告
          </button>
        </div>

      {activeTab === "create" ? (
        <div className="p-4 max-w-xl mx-auto">
          <div className="mb-6 p-4 rounded-xl bg-secondary/30 border border-border">
            <div className="flex items-center gap-2 mb-2">
              <Coins className="h-5 w-5 text-yellow-500" />
              <span className="font-bold">残高: {balance.toLocaleString()} コイン</span>
            </div>
            <p className="text-sm text-muted-foreground">
              広告料金: {AD_CONFIG.COST_PER_DAY}コイン/日
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-2">
                <Megaphone className="inline h-4 w-4 mr-1" />
                広告文 <span className="text-destructive">*</span>
              </label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="広告の内容を入力..."
                maxLength={AD_CONFIG.MAX_CONTENT_LENGTH}
                rows={4}
                className="w-full px-4 py-3 rounded-xl bg-secondary/50 border border-border focus:outline-none focus:ring-2 focus:ring-primary resize-none"
              />
              <p className="text-xs text-muted-foreground mt-1 text-right">
                {content.length}/{AD_CONFIG.MAX_CONTENT_LENGTH}
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">
                <ImageIcon className="inline h-4 w-4 mr-1" />
                画像・動画（任意）
              </label>
              
              {mediaUrl ? (
                <div className="relative rounded-xl overflow-hidden border border-border">
                  {mediaType === "video" ? (
                    <video src={mediaUrl} controls className="w-full max-h-48 object-contain bg-black" />
                  ) : (
                    <img src={mediaUrl} alt="プレビュー" className="w-full max-h-48 object-contain" />
                  )}
                  <button
                    type="button"
                    onClick={removeMedia}
                    className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 text-white hover:bg-black/90 transition-colors"
                    aria-label="メディアを削除"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                    isDragging
                      ? "border-primary bg-primary/10"
                      : "border-border hover:border-primary/50 hover:bg-secondary/30"
                  }`}
                >
                  {uploading ? (
                    <div className="flex flex-col items-center gap-2">
                      <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                      <p className="text-sm text-muted-foreground">アップロード中...</p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-2">
                      <div className="flex gap-2">
                        <ImageIcon className="h-6 w-6 text-muted-foreground" />
                        <Video className="h-6 w-6 text-muted-foreground" />
                      </div>
                      <p className="text-sm text-muted-foreground">
                        クリックまたはドラッグ&ドロップ
                      </p>
                      <p className="text-xs text-muted-foreground">
                        画像: 5MBまで / 動画: 50MBまで
                      </p>
                    </div>
                  )}
                </div>
              )}
              
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                onChange={handleFileSelect}
                className="hidden"
                aria-label="画像または動画をアップロード"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">
                <LinkIcon className="inline h-4 w-4 mr-1" />
                リンクURL（任意）
              </label>
              <input
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://example.com"
                className="w-full px-4 py-3 rounded-xl bg-secondary/50 border border-border focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">
                <Calendar className="inline h-4 w-4 mr-1" />
                掲載期間
              </label>
              <div className="flex items-center gap-4">
                <input
                  type="range"
                  id="ad-duration"
                  min={AD_CONFIG.MIN_DAYS}
                  max={AD_CONFIG.MAX_DAYS}
                  value={days}
                  onChange={(e) => setDays(parseInt(e.target.value))}
                  className="flex-1"
                  aria-label="掲載期間"
                />
                <span className="font-bold w-20 text-right">{days}日間</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-primary/10 border border-primary/30">
              <div className="flex justify-between items-center">
                <span className="font-medium">合計コスト</span>
                <span className="text-2xl font-bold text-primary">{cost.toLocaleString()} コイン</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !content.trim() || balance < cost}
              className="w-full py-3 rounded-full bg-[#1d9bf0] text-white font-bold hover:bg-[#1a8cd8] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? "作成中..." : "広告を作成"}
            </button>
          </form>
        </div>
      ) : (
        <div className="p-4">
          {loadingAds ? (
            <div className="text-center py-8 text-muted-foreground">読み込み中...</div>
          ) : myAds.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Megaphone className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>まだ広告がありません</p>
              <button
                type="button"
                onClick={() => setActiveTab("create")}
                className="mt-4 px-6 py-2 rounded-full bg-primary text-primary-foreground font-bold"
              >
                広告を作成
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {myAds.map((ad) => (
                <div key={ad.id} className="p-4 rounded-xl border border-border bg-secondary/20">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-2">
                      {getStatusBadge(ad)}
                      <span className="text-xs text-muted-foreground">
                        {formatDistanceToNow(parseDbDate(ad.created_at), { locale: ja, addSuffix: true })}
                      </span>
                    </div>
                    <span className="text-sm font-medium text-yellow-500">{ad.cost}コイン</span>
                  </div>
                  
                  <p className="text-foreground mb-3 whitespace-pre-wrap">{ad.content}</p>
                  
                  {ad.image_url && (
                    ad.image_url.includes(".mp4") || ad.image_url.includes(".webm") || ad.image_url.includes(".mov") ? (
                      <video src={ad.image_url} controls className="rounded-lg mb-3 max-h-48 w-full object-contain bg-black" />
                    ) : (
                      <img src={ad.image_url} alt="" className="rounded-lg mb-3 max-h-48 object-cover" />
                    )
                  )}
                  
                  {ad.link_url && (
                    <a href={ad.link_url} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline block mb-3">
                      {ad.link_url}
                    </a>
                  )}
                  
                  <div className="flex items-center gap-4 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Eye className="h-4 w-4" />
                      {ad.impressions.toLocaleString()} 表示
                    </span>
                    <span className="flex items-center gap-1">
                      <MousePointer className="h-4 w-4" />
                      {ad.clicks.toLocaleString()} クリック
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="h-4 w-4" />
                      {parseDbDate(ad.ends_at).toLocaleDateString("ja-JP")}まで
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
