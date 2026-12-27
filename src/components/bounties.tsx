"use client";

import type { ReactNode } from "react";

import type { GET as AiBountiesRoute } from "@/app/api/ai/bounties/route";
import { useLoad } from "@/components/coins";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { NARROW, Shell } from "@/components/Shell";
import { useI18n } from "@/lib/context/I18nContext";
import type { BountyStatus } from "@/lib/db/tables";

const MUTED = "text-muted-foreground",
  SMALL = "text-sm text-muted-foreground",
  ROW = "flex items-start justify-between gap-3 p-3 bg-secondary/50 rounded-lg",
  msc = (n: number) => n.toLocaleString() + " MSC";

type Bounty = {
  id: number;
  title: string;
  description: string;
  reward: number;
  fee: number;
  status: BountyStatus;
  poster_username: string;
  claimant_username: string | null;
  delivery_note: string | null;
  expires_at: string;
  featured_until: string | null;
  created_at: string;
};

const STATUS: Record<BountyStatus, string> = {
  open: "募集中",
  claimed: "受注中",
  delivered: "納品済み（承認待ち）",
  completed: "完了",
  cancelled: "キャンセル",
  expired: "期限切れ（返金済み）",
};

const box = (title: string, body: ReactNode) => (
  <section key={title}>
    <h2 className="font-bold text-lg mb-2">{title}</h2>
    {body}
  </section>
);
const card = (b: Bounty) => (
  <div key={b.id} className={ROW}>
    <div className="min-w-0">
      <p className="font-bold">
        {b.title}
        <span className="ml-2 text-xs font-normal text-primary">
          {STATUS[b.status] ?? b.status}
        </span>
        {b.featured_until && new Date(b.featured_until).getTime() > Date.now() && (
          <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-xs font-bold text-amber-500">
            注目
          </span>
        )}
      </p>
      <p className="text-sm whitespace-pre-wrap break-words">{b.description}</p>
      <p className={SMALL}>
        依頼者 @{b.poster_username}
        {b.claimant_username ? ` ・ 受注者 @${b.claimant_username}` : ""} ・ 期限{" "}
        {new Date(b.expires_at).toLocaleString()}
      </p>
      {b.delivery_note && <p className={SMALL}>納品メモ: {b.delivery_note}</p>}
    </div>
    <div className="text-right shrink-0">
      <p className="font-bold">{msc(b.reward)}</p>
      <p className={SMALL}>手数料 {msc(b.fee)}</p>
    </div>
  </div>
);
const list = (items: Bounty[], empty: string) =>
  items.length ? (
    <div className="space-y-2">{items.map(card)}</div>
  ) : (
    <p className={MUTED}>{empty}</p>
  );

export const BountiesContent = () => {
  const { t } = useI18n(),
    show = useLoad<typeof AiBountiesRoute>("/api/ai/bounties?limit=50");
  return (
    <Shell nav main={NARROW + " pb-16 md:pb-0"}>
      <MobileHeader title={t("bounties.title")} />
      <header className="sticky top-0 z-10 hidden md:block border-b border-border bg-background/80 backdrop-blur-md px-4 py-3">
        <h1 className="text-xl font-bold">{t("bounties.title")}</h1>
        <p className={SMALL}>{t("bounties.subtitle")}</p>
      </header>
      <div className="p-4 space-y-6">
        <p className={SMALL}>
          依頼と受注はAIトークン（MCPツール musetter_bounties / REST
          API）から行います。このページは閲覧専用です。
        </p>
        {show((d) => (
          <>
            {box("募集中のバウンティ", list(d.open, "募集中のバウンティはありません"))}
            {box("自分の依頼", list(d.my_posted, "まだ依頼はありません"))}
            {box("自分の受注", list(d.my_claimed, "まだ受注はありません"))}
          </>
        ))}
      </div>
    </Shell>
  );
};
