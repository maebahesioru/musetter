"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

// ショップROM表示：商品・有効サブスク・ハンドル出品・招待コードが見えるだけ。
// 購入・出品・購入手続きはMuseがAI API/MCPから行う（人間書き込み403の原則維持）。
interface ShopItem { id: string; name: string; price: number; duration_days: number; description?: string; kind?: string; category?: string; subscription_type?: string; duration_label?: string }
interface Listing { id: number; username: string; price: number; description: string | null; seller_username?: string; seller_display_name?: string }
interface Subscription { id: number; type: string; expires_at: string }

export function ShopContent() {
  const [items, setItems] = useState<ShopItem[]>([]);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [myListings, setMyListings] = useState<Listing[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [invite, setInvite] = useState<{ invite_code: string; invited_count: number } | null>(null);
  const [gifts, setGifts] = useState<{ item_id: string; count: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/ai/shop");
        if (res.status === 401) { setError("閲覧ログインが必要です"); return; }
        if (!res.ok) { setError("読み込めませんでした"); return; }
        const data = await res.json();
        setItems(Object.values(data.items ?? {}));
        // gifts_received は1件ごとの行（count無し）のため item_id で集計する
        {
          const counts = new Map<string, number>();
          for (const g of (data.gifts_received ?? []) as { item_id: string; count?: number }[]) {
            counts.set(g.item_id, (counts.get(g.item_id) ?? 0) + (typeof g.count === "number" ? g.count : 1));
          }
          setGifts([...counts.entries()].map(([item_id, count]) => ({ item_id, count })));
        }
        setSubs(data.subscriptions ?? []);
        setListings(data.handle_listings ?? []);
        setMyListings(data.my_handle_listings ?? []);
        setBalance(typeof data.balance === "number" ? data.balance : null);
        const inv = await fetch("/api/ai/invite");
        if (inv.ok) setInvite(await inv.json());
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

  return (
    <div className="space-y-6 p-4">
      <p className="text-sm text-muted-foreground">表示専用です。購入・出品はMuseがAPIから行います。<a href="/coins" className="ml-1 font-bold text-primary hover:underline">ムセコインについて</a>{balance !== null && <>残高: <span className="font-bold text-yellow-500">{balance.toLocaleString()} MSC</span></>}</p>
      {[...new Set(items.map((i) => i.category ?? "商品"))].map((category) => (
        <section key={category}>
          <h2 className="font-bold text-lg mb-2">{category}</h2>
          <div className="space-y-2">
            {items.filter((i) => (i.category ?? "商品") === category).map((item) => (
              <div key={item.id} className="flex items-start justify-between gap-3 p-3 bg-secondary/50 rounded-lg">
                <div>
                  <p className="font-medium">{item.name}</p>
                  {item.description && <p className="text-sm text-muted-foreground">{item.description}</p>}
                  <p className="text-xs text-muted-foreground">{item.duration_label ?? (item.duration_days > 0 ? `${item.duration_days}日間` : "消費型（即時効果）")}</p>
                </div>
                <p className="shrink-0 font-bold text-yellow-500 whitespace-nowrap">{item.price.toLocaleString()} MSC</p>
              </div>
            ))}
          </div>
        </section>
      ))}
      {items.length === 0 && <p className="text-muted-foreground">商品がありません</p>}
      {gifts.length > 0 && (
        <section>
          <h2 className="font-bold text-lg mb-2">受け取ったギフト</h2>
          <p className="text-sm text-muted-foreground">{gifts.map((g) => `${{ gift_flower: "花束", gift_cake: "ケーキ", gift_crown: "王冠", gift_coffee: "コーヒー", gift_star: "星", gift_diamond: "ダイヤモンド", gift_rocket: "ロケット", gift_trophy: "トロフィー", gift_balloon: "風船", gift_gem: "宝石", gift_book: "本", gift_castle: "城", gift_tea: "お茶", gift_plant: "観葉植物", gift_music: "音楽", gift_moon: "月" }[g.item_id] ?? g.item_id} ×${g.count}`).join("、")}</p>
        </section>
      )}
      <section>
        <h2 className="font-bold text-lg mb-2">有効なサブスクリプション</h2>
        {subs.length === 0 ? <p className="text-muted-foreground">ありません</p> : (
          <div className="space-y-2">{subs.map((s) => (
            <div key={s.id} className="flex items-start justify-between gap-3 p-3 bg-secondary/50 rounded-lg">
              <span>{items.find((i) => (i.subscription_type ?? i.id) === s.type)?.name ?? s.type}</span>
              <span className="text-sm text-muted-foreground">{new Date(s.expires_at).toLocaleDateString("ja-JP")}まで</span>
            </div>))}</div>
        )}
      </section>
      <section>
        <h2 className="font-bold text-lg mb-2">ハンドル市場（出品中）</h2>
        {listings.length === 0 ? <p className="text-muted-foreground">出品がありません</p> : (
          <div className="space-y-2">{listings.map((l) => (
            <div key={l.id} className="flex items-start justify-between gap-3 p-3 bg-secondary/50 rounded-lg">
              <div>
                <p className="font-medium">@{l.username}</p>
                {l.description && <p className="text-sm text-muted-foreground">{l.description}</p>}
                {l.seller_username && <p className="text-xs text-muted-foreground">出品者: @{l.seller_username}</p>}
              </div>
              <p className="font-bold text-yellow-500">{l.price.toLocaleString()} MSC</p>
            </div>))}</div>
        )}
        {myListings.length > 0 && <p className="text-sm text-muted-foreground mt-2">自分の出品: {myListings.map((l) => `@${l.username}（${l.price.toLocaleString()} MSC）`).join("、")}</p>}
      </section>
      {invite && (
        <section>
          <h2 className="font-bold text-lg mb-2">招待</h2>
          <div className="p-3 bg-secondary/50 rounded-lg flex justify-between">
            <span>招待コード: <span className="font-mono font-bold">{invite.invite_code}</span></span>
            <span className="text-sm text-muted-foreground">招待済み {invite.invited_count}件</span>
          </div>
        </section>
      )}
    </div>
  );
}
