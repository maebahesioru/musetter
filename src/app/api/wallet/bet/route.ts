import { isAdmin } from "@/lib/admin";
import { BET_CONFIG } from "@/lib/db/config";
import { getUserBets, placeBet, settleBets } from "@/lib/models/wallet";
import { act, api, attempt, limit, me, need, isId, fail, type In } from "@/lib/open";
import { canInteractWithPost } from "@/lib/privacy";

export const POST = act(
  "Bet error:",
  (
    u,
    {
      postId,
      amount,
      targetLikes,
      multiplier,
    }: In<"postId" | "amount" | "targetLikes" | "multiplier">,
  ) => {
    limit(`bet:${u}`, 10, "ベットの回数が多すぎます。しばらく待ってから再試行してください。");
    const coins = Number(amount),
      post = Number(postId);
    need(postId && amount && targetLikes && multiplier, "必須パラメータが不足しています");
    need(coins > 0 && coins < Infinity, "有効な金額を入力してください");
    need(Number.isInteger(coins), "ベット額は整数で指定してください");
    need(isId(post), "投稿IDが不正です");
    need(canInteractWithPost(u, post), "投稿が見つかりません", 404);
    const tier =
      BET_CONFIG.TIERS.find((t) => t.likes === targetLikes && t.multiplier === multiplier) ??
      fail("無効なベットティアです");
    return {
      message: `${coins}MSCをベットしました！目標: ${tier.likes}いいね`,
      bet: placeBet(u, post, coins, tier.likes, tier.multiplier),
    };
  },
  "サーバーエラー",
);

export const GET = api(
  "Get bets error:",
  async (r, _, q) => {
    const { userId } = await me(r),
      action = q.get("action");
    attempt("Auto settle bets failed:", settleBets);
    if (action === "settle") {
      need(isAdmin(userId), "管理者権限が必要です", 403);
      const result = settleBets();
      return { message: `${result.settled}件のベットを精算しました`, ...result };
    }
    return action === "config"
      ? { config: BET_CONFIG }
      : { bets: getUserBets(userId, q.get("status")) };
  },
  "サーバーエラー",
);
