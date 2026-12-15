import { NextRequest, NextResponse } from "next/server";
import { requireAi, isAiAuth, readJson, aiError, resolveUserId, clampLimit, clampOffset } from "@/lib/aiAuth";
import { getOrCreateWallet, getTransactions, getWalletRanking, transferCoins, sendTip, claimDailyBonus, hasDailyBonusClaimed, placeBet, getUserBets } from "@/lib/models/wallet";
import { BET_CONFIG, COIN_REWARDS, ECONOMY_CONFIG } from "@/lib/db/schema-economy";
import { getDb } from "@/lib/db";
import { one } from "@/lib/aiOps";
import { createNotification } from "@/lib/models/notification";
import { canInteractWithPost } from "@/lib/privacy";

// ウォレット残高・取引履歴・ランキング・ベット一覧・デイリーボーナス状態
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const wallet = await getOrCreateWallet(auth.userId);
  const transactions = await getTransactions(auth.userId, clampLimit(searchParams.get("limit"), 50, 200), clampOffset(searchParams.get("offset")));
  const ranking = await getWalletRanking(
    clampLimit(searchParams.get("ranking_limit"), 10, 100),
    clampOffset(searchParams.get("ranking_offset")));
  const bets = await getUserBets(auth.userId, searchParams.get("bet_status") || undefined,
    clampLimit(searchParams.get("bet_limit"), 1000, 1000),
    clampOffset(searchParams.get("bet_offset")));
  return NextResponse.json({
    wallet, transactions, ranking, bets,
    daily_bonus_claimed: await hasDailyBonusClaimed(auth.userId),
    bet_config: BET_CONFIG, rewards: COIN_REWARDS, economy_config: ECONOMY_CONFIG,
    transferable_balance: wallet.balance - (wallet.locked_balance ?? 0),
  });
}
// { action: "daily_bonus" }
// { action: "transfer", to, amount, message?, idempotency_key? }
// { action: "tip", to, amount, post_id?, message?, idempotency_key? }
// { action: "bet", post_id, amount, target_likes, multiplier }
// transfer/tip は Idempotency-Key ヘッダー（または body の idempotency_key）で
// 二重送金を防止できる。同じキー＋同じ内容の再送は duplicate:true で成功を返し、
// 同じキー＋違う内容は 409 を返す。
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
    const amount = typeof body.amount === "number" && Number.isInteger(body.amount) ? body.amount : NaN;
    if (!Number.isFinite(amount) || amount <= 0) return aiError("amount は正の整数で指定してください", 400);
    const message = typeof body.message === "string" ? body.message.slice(0, 200) : undefined;
    // tip の post_id 指定時は投稿の実在と宛先=投稿者を確認する（UI版は投稿者宛に固定）
    let tipPostId: number | null = null;
    if (action === "tip" && body.post_id !== undefined && body.post_id !== null) {
      if (typeof body.post_id !== "number" || !Number.isInteger(body.post_id) || body.post_id <= 0) {
        return aiError("post_id が不正です", 400);
      }
      const post = one(db, "SELECT user_id FROM posts WHERE id = ?", [body.post_id]);
      if (!post) return aiError("投稿が見つかりません", 404);
      if (Number(post.user_id) !== targetId) return aiError("チップの宛先（to）は投稿者と一致させてください", 400);
      if (!(await canInteractWithPost(auth.userId, body.post_id))) return aiError("この投稿にはチップを送れません", 403);
      tipPostId = body.post_id;
    }
    const rawKey = request.headers.get("idempotency-key") ?? (typeof body.idempotency_key === "string" ? body.idempotency_key : null);
    let idempotencyKey: string | undefined;
    if (rawKey !== null) {
      const trimmedKey = rawKey.trim();
      if (!/^[A-Za-z0-9_-]{8,128}$/.test(trimmedKey)) {
        return aiError("Idempotency-Key は8〜128文字の英数字・ハイフン・アンダースコアで指定してください", 400);
      }
      idempotencyKey = trimmedKey;
    }
    const result = action === "transfer"
      ? await transferCoins(auth.userId, targetId, amount, message, idempotencyKey)
      : await sendTip(auth.userId, targetId, tipPostId, amount, message, idempotencyKey);
    if (!result.success) return aiError(result.error || "送金に失敗しました", result.conflict ? 409 : 400);
    // チップ/送金通知（冪等な再送では二重通知しない）
    if (!result.duplicate) {
      if (action === "tip") {
        await createNotification(targetId, auth.userId, "tip", tipPostId ?? undefined, undefined, { data: { amount: result.net_amount ?? amount, fee: result.fee ?? 0 } });
      } else {
        await createNotification(targetId, auth.userId, "transfer", undefined, undefined, { data: { amount: result.net_amount ?? amount, fee: result.fee ?? 0, message: message ?? null } });
      }
    }
    const wallet = await getOrCreateWallet(auth.userId);
    return NextResponse.json({ ...result, balance: wallet.balance });
  }
  if (action === "bet") {
    const postId = typeof body.post_id === "number" && Number.isInteger(body.post_id) && body.post_id > 0 ? body.post_id : NaN;
    const amount = typeof body.amount === "number" && Number.isInteger(body.amount) ? body.amount : NaN;
    const targetLikes = typeof body.target_likes === "number" && Number.isInteger(body.target_likes) ? body.target_likes : NaN;
    const multiplier = typeof body.multiplier === "number" ? body.multiplier : NaN;
    if (![postId, amount, targetLikes, multiplier].every(Number.isFinite)) return aiError("post_id, amount, target_likes, multiplier が必要です", 400);
    if (!(await canInteractWithPost(auth.userId, postId))) return aiError("この投稿にはベットできません", 403);
    const result = await placeBet(auth.userId, postId, amount, targetLikes, multiplier);
    if (!result.success) return aiError(result.error || "ベットに失敗しました", 400);
    return NextResponse.json(result, { status: 201 });
  }
  return aiError("action は daily_bonus|transfer|tip|bet です", 400);
}
