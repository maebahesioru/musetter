"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Avatar, Back } from "@/components/base";
import { AdsContent, ShopContent, useLoad } from "@/components/coins";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { NARROW, Shell } from "@/components/Shell";
import type { Author } from "@/lib/contentTypes";
import { useI18n } from "@/lib/context/I18nContext";
import { parseDbDate } from "@/lib/utils/date";

type Data = {
  wallet: Record<"balance" | "locked_balance" | "total_earned" | "total_spent", number>;
  daily_bonus_claimed: boolean;
  transactions: {
    id: number;
    type: string;
    amount: number;
    balance_after: number;
    description: string;
    created_at: string;
  }[];
  ranking: (Author & { user_id: number; balance: number })[];
  bets: {
    id: number;
    post_id: number;
    amount: number;
    target_likes: number;
    multiplier: number;
    status: string;
    payout: number;
    post_content: string | null;
    post_likes: number | null;
    username: string | null;
  }[];
};
const TABS = [
    ["overview", "概要"],
    ["shop", "ショップ"],
    ["ads", "広告"],
    ["history", "履歴"],
    ["bets", "ベット"],
    ["ranking", "ランキング"],
    ["transfer", "送金"],
  ],
  LABELS: Record<string, string> = {
    signup_bonus: "🎁 新規登録ボーナス",
    daily_bonus: "📅 デイリーボーナス",
    weekly_streak_bonus: "🔥 週間連続ボーナス",
    post_reward: "📝 投稿報酬",
    first_post_bonus: "🌟 初投稿ボーナス",
    like_reward: "❤️ いいね報酬",
    retweet_reward: "🔄 リツイート報酬",
    comment_reward: "💬 コメント報酬",
    follow_reward: "👥 フォロー報酬",
    following_reward: "➕ フォロー報酬",
    profile_complete: "✨ プロフィール完成",
    first_like_bonus: "🎉 初いいねボーナス",
    viral_post_bonus: "🚀 バズ投稿ボーナス",
    viral_50_bonus: "💥 50いいね達成",
    viral_100_bonus: "🚀 100いいね達成",
    poll_vote_reward: "🗳️ 投票参加報酬",
    poll_created_reward: "📊 投票作成報酬",
    bookmark_reward: "🔖 ブックマーク報酬",
    share_reward: "📢 シェア報酬",
    invite_bonus: "👋 招待ボーナス",
    tip_sent: "💸 チップ送信",
    tip_received: "💰 チップ受取",
    transfer_sent: "📤 送金",
    transfer_received: "📥 受取",
    bet_placed: "🎰 ベット",
    bet_won: "🎉 ベット勝利",
    bet_lost: "😢 ベット敗北",
    bet_refund: "↩️ ベット返金",
    admin_grant: "🛠️ 管理者付与",
    admin_confiscate: "🛠️ 管理者没収",
    ad_purchase: "📣 広告掲載",
    subscription_purchase: "🛍️ ショップ購入",
    subscription_renew: "🛍️ ショップ更新",
    username_change_pass: "🪪 ユーザー名変更パス",
    post_boost: "📢 投稿ブースト",
    gift_sent: "🎁 ギフト送信",
    super_like_sent: "💖 スーパーいいね送信",
    gacha_purchase: "🎰 ガチャ購入",
    gacha_prize: "🎊 ガチャ当選",
    decor_gacha_purchase: "🎨 装飾ガチャ購入",
    bounty_escrow: "📋 バウンティ預け入れ",
    bounty_topup: "📋 バウンティ増額",
    bounty_payout: "📋 バウンティ報酬",
    bounty_refund: "↩️ バウンティ返金",
    bounty_boost_purchase: "📋 バウンティ注目ブースト",
    handle_purchase: "🏷️ ハンドル購入",
    handle_sale: "🏷️ ハンドル売却",
  };
const TONES = {
    normal: ["bg-secondary/50", "text-yellow-500"],
    highlight: ["bg-orange-500/20 border border-orange-500/50", "text-orange-500"],
    win: ["bg-green-500/20 border border-green-500/50", "text-green-500"],
  },
  REWARDS: [
    title: string,
    rewards: [label: string, amount: string, tone?: keyof typeof TONES][],
  ][] = [
    [
      "📌 基本報酬",
      [
        ["🎁 新規登録", "30 MSC"],
        ["📅 デイリーログイン", "10+ MSC"],
        ["🔥 7日連続ログイン", "+30 MSC", "highlight"],
        ["✨ プロフィール完成", "20 MSC"],
      ],
    ],
    [
      "📝 投稿報酬",
      [
        ["📝 投稿作成", "5 MSC"],
        ["🌟 1日最初の投稿", "+10 MSC"],
        ["📊 投票を作成", "3 MSC"],
      ],
    ],
    [
      "💬 エンゲージメント報酬",
      [
        ["❤️ いいねを受け取る", "1 MSC"],
        ["🔄 リツイートされる", "2 MSC"],
        ["💬 コメントを受け取る", "2 MSC"],
        ["👥 フォローされる", "3 MSC"],
        ["➕ 他のユーザーをフォロー", "1 MSC"],
        ["🗳️ 投票に参加", "1 MSC"],
        ["🔖 ブックマーク追加", "1 MSC"],
      ],
    ],
    [
      "🚀 バズボーナス",
      [
        ["🎉 初めていいねをもらう", "5 MSC"],
        ["🔥 10いいね達成", "5 MSC"],
        ["💥 50いいね達成", "15 MSC"],
        ["🚀 100いいね達成", "50 MSC", "highlight"],
      ],
    ],
    ["🎰 ベット", [["🎰 ベット勝利", "1.4〜4倍", "win"]]],
    [
      "🎁 その他",
      [
        ["👋 友達を招待", "30 MSC"],
        ["💰 チップを受け取る", "任意"],
      ],
    ],
  ];
const NONE = "text-muted-foreground text-center py-8",
  TINY = "text-xs text-muted-foreground",
  msc = (n: number) => n.toLocaleString() + " MSC",
  BETS: Record<string, [string, string, string]> = {
    won: ["text-green-500", "text-green-500", "🎉 勝利"],
    lost: ["text-red-500", "text-red-500", "😢 敗北"],
    active: ["text-yellow-500", "text-yellow-500", "⏳ 進行中"],
    settling: ["text-yellow-500", "text-yellow-500", "⏳ 精算中"],
    refunded: ["text-muted-foreground", "text-muted-foreground", "↩️ 返金済み"],
    expired: ["text-muted-foreground", "text-muted-foreground", "期限切れ"],
  };

export default function WalletPage() {
  const { t } = useI18n(),
    [tab, setTab] = useState("overview"),
    show = useLoad<Data>("/api/ai/wallet?limit=100");
  useEffect(() => {
    const at = new URLSearchParams(window.location.search).get("tab");
    // oxlint-disable-next-line react/set-state-in-effect
    if (at && TABS.some(([k]) => k === at)) setTab(at);
  }, []);
  return (
    <Shell nav main={NARROW + " pb-16 md:pb-0"}>
      <MobileHeader title={t("wallet.title")} />
      <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b border-border p-4">
        <div className="flex items-center gap-4">
          <Back c="p-2 hover:bg-secondary rounded-full transition-colors" icon="w-5 h-5" />
          <div>
            <h1 className="text-xl font-bold">💰 ムセコイン</h1>
            <p className="text-sm text-muted-foreground">ウォレット</p>
          </div>
        </div>
      </div>
      <p className="border-b border-border px-4 py-2 text-sm text-muted-foreground">
        {t("wallet.note")}
        <Link href="/coins" className="ml-1 font-bold text-primary hover:underline">
          {t("nav.aboutCoins")}
        </Link>
      </p>
      {show(
        ({
          wallet: { balance, locked_balance: locked, total_earned, total_spent },
          daily_bonus_claimed,
          transactions,
          ranking,
          bets,
        }) => (
          <>
            <div className="p-4">
              <div className="bg-gradient-to-r from-yellow-600 to-orange-600 rounded-2xl p-6 text-white">
                <p className="text-sm opacity-80">現在の残高</p>
                <p className="text-4xl font-bold mt-1">
                  {balance.toLocaleString()} <span className="text-lg">MSC</span>
                </p>
                <div className="flex gap-6 mt-4 text-sm">
                  {(
                    [
                      ["総獲得", total_earned],
                      ["送金可", balance - locked],
                      ["総消費", total_spent],
                    ] as const
                  ).map(([label, n]) => (
                    <div key={label}>
                      <p className="opacity-80">{label}</p>
                      <p className="font-semibold">{msc(n)}</p>
                    </div>
                  ))}
                </div>
              </div>
              {locked > 0 && (
                <p className="mt-3 text-xs text-muted-foreground">
                  うち {msc(locked)}{" "}
                  は登録・デイリー等の自己発行分で、送金・チップ・ベットには使えません（ショップ・広告では使用可）。
                </p>
              )}
              <div className="w-full mt-4 px-4 py-3 bg-secondary text-muted-foreground text-sm font-bold leading-snug rounded-2xl sm:rounded-full text-center">
                {daily_bonus_claimed
                  ? "✅ 本日のボーナス受取済み"
                  : "🎁 本日のデイリーボーナス未受取（受取はMuseがAPIから行います）"}
              </div>
            </div>
            <div className="flex border-b border-border overflow-x-auto">
              {TABS.map(([k, label]) => (
                <button
                  type="button"
                  key={k}
                  onClick={() => setTab(k)}
                  className={
                    "flex-1 min-w-0 whitespace-nowrap px-0 py-3 text-center text-[11px] font-medium transition sm:px-3 sm:text-sm " +
                    (tab === k
                      ? "text-yellow-500 border-b-2 border-yellow-500"
                      : "text-muted-foreground hover:text-foreground hover:bg-secondary/50")
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            {tab === "shop" ? (
              <ShopContent />
            ) : tab === "ads" ? (
              <AdsContent />
            ) : (
              <div className="p-4">
                {tab === "overview" ? (
                  <div className="space-y-4">
                    <h2 className="font-bold text-lg">コインの獲得方法</h2>
                    {REWARDS.map(([title, rewards]) => (
                      <div key={title}>
                        <h3 className="text-sm text-muted-foreground mb-2">{title}</h3>
                        <div className="space-y-2">
                          {rewards.map(([label, amount, tone = "normal"]) => (
                            <div
                              key={label}
                              className={
                                "flex items-center justify-between p-3 rounded-lg " + TONES[tone][0]
                              }
                            >
                              <span>{label}</span>
                              <span className={"font-semibold " + TONES[tone][1]}>{amount}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : tab === "history" ? (
                  !transactions.length ? (
                    <p className={NONE}>取引履歴がありません</p>
                  ) : (
                    <div className="space-y-2">
                      {transactions.map((x) => (
                        <div
                          key={x.id}
                          className="flex items-center justify-between p-3 bg-secondary/50 rounded-lg"
                        >
                          <div>
                            <p className="font-medium">{LABELS[x.type] || x.type}</p>
                            <p className="text-sm text-muted-foreground">{x.description}</p>
                            <p className={TINY}>
                              {parseDbDate(x.created_at).toLocaleString("ja-JP")}
                            </p>
                          </div>
                          <div className="text-right">
                            <p
                              className={
                                "font-bold " + (x.amount > 0 ? "text-green-500" : "text-red-500")
                              }
                            >
                              {x.amount > 0 && "+"}
                              {x.amount} MSC
                            </p>
                            <p className={TINY}>残高: {x.balance_after} MSC</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                ) : tab === "bets" ? (
                  !bets.length ? (
                    <p className={NONE}>ベット履歴がありません</p>
                  ) : (
                    <div className="space-y-2">
                      {bets.map((b) => {
                        const [color, tint, label] = BETS[b.status] ?? [
                            "text-yellow-500",
                            "text-muted-foreground",
                            "期限切れ",
                          ],
                          gone = "（削除された投稿）";
                        return (
                          <Link
                            key={b.id}
                            href={"/post/" + b.post_id}
                            className="block p-3 bg-secondary/50 rounded-lg hover:bg-secondary transition"
                          >
                            <div className="flex items-start justify-between">
                              <div className="flex-1 min-w-0">
                                <p className="text-sm text-muted-foreground">
                                  {b.username ? "@" + b.username : gone}
                                </p>
                                <p className="text-sm truncate">{b.post_content ?? gone}</p>
                                <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                                  <span>目標: {b.target_likes}いいね</span>
                                  <span>•</span>
                                  <span>現在: {b.post_likes ?? "―"}いいね</span>
                                  <span>•</span>
                                  <span>{b.multiplier}倍</span>
                                </div>
                              </div>
                              <div className="text-right ml-2">
                                <p className={"font-bold " + color}>
                                  {b.status === "won"
                                    ? "+" + b.payout
                                    : b.status === "lost"
                                      ? "-" + b.amount
                                      : b.amount}{" "}
                                  MSC
                                </p>
                                <p className={"text-xs " + tint}>{label}</p>
                              </div>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  )
                ) : tab === "ranking" ? (
                  !ranking.length ? (
                    <div className="text-center py-8 text-muted-foreground">
                      <p>ランキングデータがありません</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {ranking.map((u, i) => (
                        <Link
                          key={u.user_id}
                          href={"/" + u.username}
                          className="flex items-center gap-3 p-3 bg-secondary/50 rounded-lg hover:bg-secondary transition"
                        >
                          <span className="text-2xl font-bold text-muted-foreground w-8">
                            {["🥇", "🥈", "🥉"][i] ?? i + 1}
                          </span>
                          <Avatar src={u.avatar_url} c="w-10 h-10 rounded-full object-cover" />
                          <div className="flex-1 min-w-0">
                            <p className="font-bold truncate">{u.display_name}</p>
                            <p className="text-sm text-muted-foreground truncate">@{u.username}</p>
                          </div>
                          <p className="text-yellow-500 font-bold">{msc(u.balance)}</p>
                        </Link>
                      ))}
                    </div>
                  )
                ) : (
                  <div className="space-y-2 text-muted-foreground">
                    <p>{t("wallet.transferNote")}</p>
                    <p className="text-sm">{t("wallet.historyNote")}</p>
                  </div>
                )}
              </div>
            )}
          </>
        ),
        [
          t("common.loading"),
          t("wallet.needViewLogin"),
          t("wallet.loadFailed"),
          t("wallet.viewLogin"),
        ],
      )}
    </Shell>
  );
}
