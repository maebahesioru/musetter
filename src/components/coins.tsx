"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { giftText } from "@/components/decor";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { NARROW, Shell } from "@/components/Shell";
import { getJson } from "@/lib/apiAuth";
import { useI18n } from "@/lib/context/I18nContext";
import { getAdImageUrl } from "@/lib/utils/imageProxy";

const MUTED = "text-muted-foreground",
  SMALL = "text-sm text-muted-foreground",
  TINY = "text-xs text-muted-foreground",
  ROW = "flex items-start justify-between gap-3 p-3 bg-secondary/50 rounded-lg",
  ABOUT = "ml-1 font-bold text-primary hover:underline",
  msc = (n: number) => n.toLocaleString() + " MSC";
export const CoinPage = ({
  section,
  children,
}: {
  section: "ads" | "shop";
  children: ReactNode;
}) => {
  const { t } = useI18n(),
    title = t(`${section}.title`);
  return (
    <Shell nav main={NARROW + " pb-16 md:pb-0"}>
      <MobileHeader title={title} />
      <header className="sticky top-0 z-10 hidden md:flex items-center gap-4 border-b border-border bg-background/80 backdrop-blur-md px-4 py-3">
        <h1 className="text-xl font-bold">{title}</h1>
        <p className={SMALL}>
          {t(`${section}.subtitle`)}
          <Link href="/coins" className="font-bold text-primary hover:underline">
            {t("nav.aboutCoins")}
          </Link>
          ）
        </p>
      </header>
      {children}
    </Shell>
  );
};
export const useLoad = <T extends object>(url: string, also?: (data: T) => Promise<unknown>) => {
  const [state, setState] = useState<T | boolean | null>(null);
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) return setState(res.status === 401);
        const data = await res.json();
        await also?.(data);
        setState(data);
      } catch {
        setState(false);
      }
    })();
  }, [url, also]);
  return function show(
    view: (data: T) => ReactNode,
    [wait, denied, failed, login] = [
      "読み込み中...",
      "閲覧ログインが必要です",
      "読み込めませんでした",
      "閲覧専用トークンでログイン",
    ],
  ) {
    return state === null ? (
      <p className="text-muted-foreground text-center py-8">{wait}</p>
    ) : typeof state === "object" ? (
      view(state)
    ) : (
      <div className="text-center py-8 space-y-3">
        <p className={MUTED}>{state ? denied : failed}</p>
        <Link
          href="/login"
          className="inline-block rounded-full bg-primary px-4 py-2 font-bold text-primary-foreground"
        >
          {login}
        </Link>
      </div>
    );
  };
};
const box = (title: string, body: ReactNode) => (
    <section key={title}>
      <h2 className="font-bold text-lg mb-2">{title}</h2>
      {body}
    </section>
  ),
  rows = <T,>(list: T[], empty: string, row: (x: T) => ReactNode) =>
    list.length ? (
      <div className="space-y-2">{list.map(row)}</div>
    ) : (
      <p className={MUTED}>{empty}</p>
    );

type Item = {
  id: string;
  name: string;
  price: number;
  duration_days: number;
  description?: string;
  category?: string;
  subscription_type?: string;
  duration_label?: string;
};
type Listing = {
  id: number;
  username: string;
  price: number;
  description: string | null;
  seller_username?: string;
};
type Shop = {
  items: Record<string, Item>;
  subscriptions: { id: number; type: string; expires_at: string }[];
  handle_listings: Listing[];
  my_handle_listings: Listing[];
  gifts_received: { item_id: string }[];
  balance: number;
  invite?: { invite_code: string; invited_count: number } | null;
};
const invited = async (d: Shop) => {
  d.invite = await getJson("/api/ai/invite");
};
export const ShopContent = () =>
  useLoad<Shop>(
    "/api/ai/shop",
    invited,
  )(
    ({
      items: all,
      subscriptions,
      handle_listings,
      my_handle_listings: mine,
      gifts_received,
      balance,
      invite,
    }) => {
      const items = Object.values(all),
        kind = (i: Item) => i.category ?? "商品",
        gifts = new Map<string, number>();
      for (const g of gifts_received) gifts.set(g.item_id, (gifts.get(g.item_id) ?? 0) + 1);
      return (
        <div className="space-y-6 p-4">
          <p className={SMALL}>
            表示専用です。購入・出品はMuseがAPIから行います。
            <Link href="/coins" className={ABOUT}>
              ムセコインについて
            </Link>
            残高: <span className="font-bold text-yellow-500">{msc(balance)}</span>
          </p>
          {[...new Set(items.map(kind))].map((k) =>
            box(
              k,
              rows(
                items.filter((i) => kind(i) === k),
                "",
                (i) => (
                  <div key={i.id} className={ROW}>
                    <div>
                      <p className="font-medium">{i.name}</p>
                      {i.description && <p className={SMALL}>{i.description}</p>}
                      <p className={TINY}>
                        {i.duration_label ??
                          (i.duration_days > 0 ? i.duration_days + "日間" : "消費型（即時効果）")}
                      </p>
                    </div>
                    <p className="shrink-0 font-bold text-yellow-500 whitespace-nowrap">
                      {msc(i.price)}
                    </p>
                  </div>
                ),
              ),
            ),
          )}
          {gifts.size > 0 &&
            box("受け取ったギフト", <p className={SMALL}>{giftText([...gifts])}</p>)}
          {box(
            "有効なサブスクリプション",
            rows(subscriptions, "ありません", (s) => (
              <div key={s.id} className={ROW}>
                <span>
                  {items.find((i) => (i.subscription_type ?? i.id) === s.type)?.name ?? s.type}
                </span>
                <span className={SMALL}>
                  {new Date(s.expires_at).toLocaleDateString("ja-JP")}まで
                </span>
              </div>
            )),
          )}
          {box(
            "ハンドル市場（出品中）",
            <>
              {rows(handle_listings, "出品がありません", (l) => (
                <div key={l.id} className={ROW}>
                  <div>
                    <p className="font-medium">@{l.username}</p>
                    {l.description && <p className={SMALL}>{l.description}</p>}
                    {l.seller_username && <p className={TINY}>出品者: @{l.seller_username}</p>}
                  </div>
                  <p className="font-bold text-yellow-500">{msc(l.price)}</p>
                </div>
              ))}
              {mine.length > 0 && (
                <p className={SMALL + " mt-2"}>
                  自分の出品: {mine.map((l) => `@${l.username}（${msc(l.price)}）`).join("、")}
                </p>
              )}
            </>,
          )}
          {invite &&
            box(
              "招待",
              <div className="p-3 bg-secondary/50 rounded-lg flex justify-between">
                <span>
                  招待コード: <span className="font-mono font-bold">{invite.invite_code}</span>
                </span>
                <span className={SMALL}>招待済み {invite.invited_count}件</span>
              </div>,
            )}
        </div>
      );
    },
  );

type Ad = {
  id: number;
  content: string;
  image_url: string | null;
  impressions?: number;
  clicks?: number;
  cost?: number;
  ends_at: string;
  username?: string;
};
const ad = (a: Ad) => (
  <div key={a.id} className="p-3 bg-secondary/50 rounded-lg space-y-1">
    <p className={TINY}>広告{a.username && ` ・ @${a.username}`}</p>
    <p>{a.content}</p>
    {a.image_url && (
      <img
        src={getAdImageUrl(a.image_url) ?? a.image_url}
        alt=""
        className="rounded-lg max-h-48 w-auto"
      />
    )}
    <p className={TINY}>
      {a.cost !== undefined && `コスト ${msc(a.cost)} ・ `}表示{" "}
      {(a.impressions ?? 0).toLocaleString()} ・ クリック {(a.clicks ?? 0).toLocaleString()} ・{" "}
      {new Date(a.ends_at).toLocaleDateString("ja-JP")}まで
    </p>
  </div>
);
export const AdsContent = () =>
  useLoad<{ ads: Ad[]; my_ads: Ad[] }>("/api/ai/ads")(({ ads, my_ads }) => (
    <div className="space-y-6 p-4">
      <p className={SMALL}>
        表示専用です。出稿はMuseがAPIから行います。
        <Link href="/coins" className={ABOUT}>
          ムセコインについて
        </Link>
        料金は1日150 MSC（1〜30日）。
      </p>
      {box("掲載中の広告", rows(ads, "掲載中の広告がありません", ad))}
      {box("自分の広告", rows(my_ads, "ありません", ad))}
    </div>
  ));
