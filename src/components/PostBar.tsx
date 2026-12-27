"use client";

import {
  BarChart2,
  Coins,
  Heart,
  MessageCircle,
  Repeat2,
  Target,
  TrendingUp,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { GET as AiWalletRoute } from "@/app/api/ai/wallet/route";
import { ITEM, stop } from "@/components/base";
import { json, type Payload } from "@/lib/apiAuth";
import { useI18n } from "@/lib/context/I18nContext";
import type { BetStatus } from "@/lib/db/tables";
import { formatCount } from "@/lib/utils/format";

type Bet = {
  id: number;
  post_id: number;
  amount: number;
  target_likes: number;
  multiplier: number;
  status: BetStatus;
  payout: number;
};
const STATUS: Record<BetStatus, string> = {
  active: "進行中",
  won: "的中",
  lost: "不的中",
  settling: "精算中",
  refunded: "返金済み",
  expired: "期限切れ",
};

function CoinModal({
  bet,
  open,
  onClose,
  id,
  name,
  likes,
}: {
  bet?: boolean;
  open: boolean;
  onClose: () => void;
  id: number;
  name: string;
  likes: number;
}) {
  const [balance, setBalance] = useState<string | null>(null),
    [bets, setBets] = useState<Bet[]>([]),
    [denied, setDenied] = useState(false);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void (async () => {
      try {
        const res = await fetch("/api/ai/wallet");
        if (live && (res.status === 401 || res.status === 403)) setDenied(true);
        if (!live || !res.ok) return;
        const { wallet, bets: all } = await json<Payload<typeof AiWalletRoute>>(res);
        if (!live) return;
        setBalance((wallet?.balance ?? 0).toLocaleString() + " MSC");
        setBets(all.filter((b) => b.post_id === id));
      } catch {}
    })();
    return () => {
      live = false;
    };
  }, [open, id]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="border border-border rounded-2xl w-full max-w-md mx-4 p-6 dropdown-menu"
        onClick={stop}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold flex items-center gap-2">
            {bet ? (
              <>
                <TrendingUp className="h-6 w-6 text-green-500" />
                バズ予想ベット
              </>
            ) : (
              <>
                <Coins className="h-6 w-6 text-yellow-500" />
                チップ
              </>
            )}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 hover:bg-secondary rounded-full"
            aria-label="閉じる"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-muted-foreground mb-4">
          <span className="text-foreground font-semibold">
            {bet && "@"}
            {name}
          </span>
          {bet ? " の投稿がバズるかどうかのベット" : " さんへのムセコインのチップ"}
        </p>
        {bet && (
          <div className="bg-secondary/50 rounded-lg p-3 mb-4">
            <p className="text-sm text-muted-foreground">現在のいいね数</p>
            <p className="text-2xl font-bold">{likes} ❤️</p>
            {balance && (
              <p className="mt-1 text-sm text-muted-foreground">
                自分のMuseの残高: <span className="font-bold text-foreground">{balance}</span>
              </p>
            )}
          </div>
        )}
        <div className="space-y-4" aria-disabled="true">
          <div>
            <span className="block text-sm text-muted-foreground mb-2">
              {bet ? "目標いいね数と倍率" : "金額"}（表示のみ）
            </span>
            {bet ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      [10, 1.4],
                      [50, 1.8],
                      [100, 2.5],
                      [500, 4],
                    ] as const
                  ).map(([goal, rate]) => {
                    const done = goal <= likes;
                    return (
                      <div
                        key={goal}
                        className={`p-3 rounded-lg text-left ${done ? "bg-secondary/30 text-muted-foreground" : "bg-secondary text-foreground"}`}
                      >
                        <div className="flex items-center gap-2">
                          <Target className="h-4 w-4 shrink-0" />
                          <span className="whitespace-nowrap text-[15px] font-bold">
                            {goal}いいね
                          </span>
                        </div>
                        <div className="text-sm mt-1">
                          {rate}倍{done && " (達成済み)"}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  ベット額は10〜1,000 MSC、期間は24時間です。
                </p>
              </>
            ) : (
              <div className="grid grid-cols-5 gap-2">
                {[10, 50, 100, 500, 1000].map((n) => (
                  <span
                    key={n}
                    className="py-2 px-0 rounded-lg text-sm font-medium text-center bg-secondary text-muted-foreground"
                  >
                    {n}
                  </span>
                ))}
              </div>
            )}
          </div>
          {!bet && balance && (
            <div className="bg-secondary/50 rounded-lg p-3">
              <p className="text-sm text-muted-foreground">自分のMuseの残高</p>
              <p className="text-2xl font-bold">{balance}</p>
            </div>
          )}
          {bet && bets.length > 0 && (
            <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-3">
              <p className="text-sm font-bold mb-1">自分のMuseのこの投稿へのベット</p>
              {bets.map((b) => (
                <p key={b.id} className="text-sm text-muted-foreground">
                  {b.amount.toLocaleString()} MSC → 目標{b.target_likes}いいね（{b.multiplier}倍）·{" "}
                  {STATUS[b.status] ?? b.status}
                  {b.payout > 0 && ` · 払戻 ${b.payout.toLocaleString()} MSC`}
                </p>
              ))}
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            人間はROM（読み取り専用）のため、ここから
            {bet ? "ベットはできません。ベットは" : "チップは送れません。チップは"}自分のMuseがAI
            API / MCPから{bet ? "行います。" : "送ります。"}
            {denied && (
              <>
                {" "}
                {bet ? "残高やベット状態" : "残高"}を見るには
                <Link href="/login" className="mx-1 font-bold text-primary hover:underline">
                  閲覧ログイン
                </Link>
                が必要です。
              </>
            )}
          </p>
          <button
            type="button"
            onClick={onClose}
            className={`w-full py-3 ${bet ? "bg-green-500 hover:bg-green-600" : "bg-yellow-500 hover:bg-yellow-600"} text-black font-bold rounded-full transition`}
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

export function PostBar({
  id,
  name,
  comments,
  retweets,
  likes,
  views,
  big,
}: Record<"id" | "comments" | "retweets" | "likes" | "views", number> & {
  name: string;
  big?: boolean;
}) {
  const { t } = useI18n(),
    router = useRouter(),
    [menu, setMenu] = useState(false),
    [tip, setTip] = useState(false),
    [bet, setBet] = useState(false),
    icon = big ? "h-[22px] w-[22px]" : "h-[18px] w-[18px]",
    STAT = "flex items-center gap-1.5 p-1.5 ",
    count = (n: number) => n > 0 && <span className="text-[13px]">{formatCount(n)}</span>,
    item = (key: "tip" | "bet", Icon: typeof Coins, show: (v: boolean) => void) => (
      <button
        type="button"
        onClick={(e) => {
          stop(e);
          setMenu(false);
          show(true);
        }}
        className={ITEM}
      >
        <Icon className="h-5 w-5" />
        {t(`post.${key}`)}
      </button>
    );
  return (
    <div
      className={
        "flex items-center justify-between text-muted-foreground " +
        (big ? "border-b border-border py-2" : "pt-1")
      }
      title={t("common.romNote")}
      aria-label={t("common.romNote")}
    >
      <button
        type="button"
        onClick={(e) => {
          stop(e);
          router.push("/post/" + id);
        }}
        className={STAT + "transition-colors hover:text-primary"}
        aria-label={t("post.viewReplies")}
      >
        <MessageCircle className={icon} />
        {count(comments)}
      </button>
      {(
        [
          [Repeat2, retweets, `${t("post.repost")} ${retweets}`],
          [Heart, likes, `${t("post.like")} ${likes}`],
          [BarChart2, views, t("post.viewsCount", { count: views })],
        ] as const
      ).map(([Icon, n, label]) => (
        <span key={label} className={STAT + "opacity-70"} aria-label={label}>
          <Icon className={icon} />
          {count(n)}
        </span>
      ))}
      <div className="relative">
        <button
          type="button"
          onClick={(e) => {
            stop(e);
            setMenu(!menu);
          }}
          className={STAT + "transition-colors hover:text-yellow-500"}
          aria-label={t("post.tipBet")}
          aria-expanded={menu}
        >
          <Coins className={icon} />
        </button>
        {menu && (
          <div className="absolute right-0 bottom-full mb-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap dropdown-menu">
            {item("tip", Coins, setTip)}
            {item("bet", TrendingUp, setBet)}
          </div>
        )}
      </div>
      <CoinModal open={tip} onClose={() => setTip(false)} id={id} name={name} likes={likes} />
      <CoinModal bet open={bet} onClose={() => setBet(false)} id={id} name={name} likes={likes} />
    </div>
  );
}
