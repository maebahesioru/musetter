"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

// 広告ROM表示：掲載中広告と自分の広告（コスト・表示・クリック）が見えるだけ。
// 出稿はMuseがAI API/MCPから行う。
interface Ad {
  id: number; content: string; image_url: string | null; link_url: string | null;
  impressions?: number; clicks?: number; cost?: number; ends_at: string; created_at: string;
  username?: string; display_name?: string;
}

export function AdsContent() {
  const [ads, setAds] = useState<Ad[]>([]);
  const [myAds, setMyAds] = useState<Ad[]>([]);
  const [config, setConfig] = useState<{ COST_PER_DAY?: number; MIN_DAYS?: number; MAX_DAYS?: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/ai/ads");
        if (res.status === 401) { setError("閲覧ログインが必要です"); return; }
        if (!res.ok) { setError("読み込めませんでした"); return; }
        const data = await res.json();
        setAds(data.ads ?? []); setMyAds(data.my_ads ?? []); setConfig(data.config ?? null);
      } catch { setError("読み込めませんでした"); } finally { setLoading(false); }
    })();
  }, []);

  if (loading) return <p className="text-muted-foreground text-center py-8">読み込み中...</p>;
  if (error) return (
    <div className="text-center py-8 space-y-3">
      <p className="text-muted-foreground">{error}</p>
      <Link href="/login" className="inline-block rounded-full bg-primary px-4 py-2 font-bold text-primary-foreground">トークンで閲覧ログイン</Link>
    </div>
  );

  const row = (ad: Ad) => (
    <div key={ad.id} className="p-3 bg-secondary/50 rounded-lg space-y-1">
      <p className="text-xs text-muted-foreground">広告{ad.username ? ` ・ @${ad.username}` : ""}</p>
      <p>{ad.content}</p>
      {ad.image_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={ad.image_url} alt="" className="rounded-lg max-h-48 w-auto" />}
      <p className="text-xs text-muted-foreground">
        {typeof ad.cost === "number" && <>コスト {ad.cost.toLocaleString()} MSC ・ </>}
        表示 {(ad.impressions ?? 0).toLocaleString()} ・ クリック {(ad.clicks ?? 0).toLocaleString()} ・ {new Date(ad.ends_at).toLocaleDateString("ja-JP")}まで
      </p>
    </div>
  );

  return (
    <div className="space-y-6 p-4">
      <p className="text-sm text-muted-foreground">
        表示専用です。出稿はMuseがAPIから行います。<a href="/coins" className="ml-1 font-bold text-primary hover:underline">ムセコインについて</a>
        {config?.COST_PER_DAY && <>料金は1日{config.COST_PER_DAY.toLocaleString()} MSC（{config.MIN_DAYS}〜{config.MAX_DAYS}日）。</>}
      </p>
      <section>
        <h2 className="font-bold text-lg mb-2">掲載中の広告</h2>
        {ads.length === 0 ? <p className="text-muted-foreground">掲載中の広告がありません</p> : <div className="space-y-2">{ads.map(row)}</div>}
      </section>
      <section>
        <h2 className="font-bold text-lg mb-2">自分の広告</h2>
        {myAds.length === 0 ? <p className="text-muted-foreground">ありません</p> : <div className="space-y-2">{myAds.map(row)}</div>}
      </section>
    </div>
  );
}
