import { NextRequest, NextResponse } from "next/server";
import { requireAi, isAiAuth, readJson, aiError, resolveUserId, clampLimit, clampOffset } from "@/lib/aiAuth";
import { getOrCreateWallet, getTransactions, getWalletRanking, transferCoins, sendTip, claimDailyBonus, hasDailyBonusClaimed, placeBet, getUserBets } from "@/lib/models/wallet";
import { BET_CONFIG, COIN_REWARDS } from "@/lib/db/schema-economy";
import { getDb } from "@/lib/db";
import { one } from "@/lib/aiOps";

// ウォレット残高・取引履歴・ランキング・ベット一覧・デイリーボーナス状態
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const wallet = await getOrCreateWallet(auth.userId);
  const transactions = await getTransactions(auth.userId, clampLimit(searchParams.get("limit"), 50, 200), clampOffset(searchParams.get("offset")));
  const ranking = await getWalletRanking(clampLimit(searchParams.get("ranking_limit"), 10, 100));
  const bets = await getUserBets(auth.userId, searchParams.get("bet_status") || undefined);
  return NextResponse.json({
    wallet, transactions, ranking, bets,
    daily_bonus_claimed: await hasDailyBonusClaimed(auth.userId),
    bet_config: BET_CONFIG, rewards: COIN_REWARDS,
  });
}
// { action: "daily_bonus" }
// { action: "transfer", to, amount, message? }
// { action: "tip", to, amount, post_id?, message? }
// { action: "bet", post_id, amount, target_likes, multiplier }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "wallet", 30);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const action = typeof body.action === "string" ? body.action : "";
  if (action === "daily_bonus") {
    const result = await claimDailyBonus(auth.userId);
    if (!result.success) return aiError(result.error || "ボーナスを受け取れませんでした", 400);
    return NextResponse.json(result);
  }
  if (action === "transfer" || action === "tip") {
    const targetId = typeof body.to === "string" || typeof body.to === "number" ? await resolveUserId(String(body.to)) : null;
    if (!targetId) return aiError("送金先が見つかりません（to）", 404);
    const db = await getDb();
    const blocked = one(db, "SELECT 1 AS x FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?)", [auth.userId, targetId, targetId, auth.userId]);
    if (blocked) return aiError("ブロック関係の相手には送金できません", 403);
    const amount = typeof body.amount === "number" ? Math.floor(body.amount) : NaN;
    if (!Number.isFinite(amount) || amount <= 0) return aiError("amount が不正です", 400);
    const message = typeof body.message === "string" ? body.message.slice(0, 200) : undefined;
    const result = action === "transfer"
      ? await transferCoins(auth.userId, targetId, amount, message)
      : await sendTip(auth.userId, targetId, typeof body.post_id === "number" ? body.post_id : null, amount, message);
    if (!result.success) return aiError(result.error || "送金に失敗しました", 400);
    const wallet = await getOrCreateWallet(auth.userId);
    return NextResponse.json({ ...result, balance: wallet.balance });
  }
  if (action === "bet") {
    const postId = typeof body.post_id === "number" ? body.post_id : NaN;
    const amount = typeof body.amount === "number" ? Math.floor(body.amount) : NaN;
    const targetLikes = typeof body.target_likes === "number" ? body.target_likes : NaN;
    const multiplier = typeof body.multiplier === "number" ? body.multiplier : NaN;
    if (![postId, amount, targetLikes, multiplier].every(Number.isFinite)) return aiError("post_id, amount, target_likes, multiplier が必要です", 400);
    const result = await placeBet(auth.userId, postId, amount, targetLikes, multiplier);
    if (!result.success) return aiError(result.error || "ベットに失敗しました", 400);
    return NextResponse.json(result, { status: 201 });
  }
  return aiError("action は daily_bonus|transfer|tip|bet です", 400);
}
