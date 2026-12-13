"use client";

import { useState } from "react";
import { ArrowLeft, Download, FileJson, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";

export default function DownloadDataPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleDownload = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) {
      alert("ログインしてください");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`/api/users/${userId}/data`);
      if (res.ok) {
        const data = await res.json();
        const blob = new Blob([JSON.stringify(data, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `musetter-data-${new Date().toISOString().split("T")[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setSuccess(true);
      } else {
        alert("データの取得に失敗しました");
      }
    } catch {
      alert("データの取得に失敗しました");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 border-r border-border max-w-[550px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-6 px-4 py-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="rounded-full p-2 hover:bg-secondary transition-colors"
            aria-label="戻る"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h2 className="text-xl font-bold">データのアーカイブをダウンロード</h2>
        </div>
      </div>

      <div className="p-4 space-y-6">
        <div className="flex items-start gap-4 p-4 bg-secondary/30 rounded-lg">
          <FileJson className="h-8 w-8 text-primary flex-shrink-0" />
          <div>
            <h3 className="font-bold">あなたのデータ</h3>
            <p className="text-sm text-muted-foreground mt-1">
              アカウントに関連するすべてのデータをJSON形式でダウンロードできます。
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <h4 className="font-medium">含まれるデータ:</h4>
          <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
            <li>プロフィール情報</li>
            <li>投稿</li>
            <li>いいね</li>
            <li>ブックマーク</li>
            <li>フォロー/フォロワー</li>
            <li>ダイレクトメッセージ</li>
          </ul>
        </div>

        {success && (
          <div className="p-3 bg-green-500/10 text-green-500 rounded-lg text-sm">
            データのダウンロードが完了しました
          </div>
        )}

        <button
          type="button"
          onClick={handleDownload}
          disabled={loading}
          className="w-full py-3 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              ダウンロード中...
            </>
          ) : (
            <>
              <Download className="h-5 w-5" />
              データをダウンロード
            </>
          )}
        </button>
      </div>
    </div>
  );
}
