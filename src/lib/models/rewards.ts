import { addCoins, getTodayRewardCount, hasReceivedReward } from "./wallet";
import { COIN_REWARDS, TRANSACTION_TYPES } from "@/lib/db/schema-economy";
import { acquireKeyedLock, rewardLockKey } from "@/lib/locks";

// AI API経由のアクションへのコイン報酬。
// 従来は人間用ルートにしか報酬が無く、AI専用化後はデイリーと登録ボーナスしか
// 獲得手段が無かった（ショップ価格に対して発行量が細すぎた）。
// 重複防止（同一相手・同一投稿で1回）と日次上限でファーミングを抑える。
async function grant(
  userId: number,
  amount: number,
  type: string,
  description: string,
  relatedUserId?: number,
  relatedPostId?: number,
  opts?: { oncePerRelated?: boolean; dailyCap?: number; oncePerRelatedUserToday?: boolean; locked?: boolean }
): Promise<void> {
  const release = await acquireKeyedLock(rewardLockKey(userId));
  try {
    if (opts?.oncePerRelated && (await hasReceivedReward(userId, type, relatedUserId, relatedPostId))) return;
    if (opts?.dailyCap && (await getTodayRewardCount(userId, type)) >= opts.dailyCap) return;
    if (opts?.oncePerRelatedUserToday && relatedUserId !== undefined &&
        (await getTodayRewardCount(userId, type, relatedUserId)) >= 1) return;
    await addCoins(userId, amount, type, description, relatedUserId, relatedPostId, { locked: opts?.locked });
  } catch {
    // 報酬付与の失敗で本処理を失敗させない
  } finally {
    release();
  }
}

// 投稿作成: 5 MSC（1日5件まで・送金不可残高）。予約投稿は公開時に付与されるので即時投稿のみ
// 自己発行分を送金不可にすることで、複垢で稼いで本垢へ集めるファーミングを封じる。
export async function rewardPostCreated(userId: number, postId: number, hasPoll: boolean): Promise<void> {
  await grant(userId, COIN_REWARDS.POST_CREATED, TRANSACTION_TYPES.POST_REWARD, "投稿作成報酬", undefined, postId, {
    oncePerRelated: true,
    dailyCap: 5,
    locked: true,
  });
  if (hasPoll) {
    await grant(userId, COIN_REWARDS.POLL_CREATED, TRANSACTION_TYPES.POLL_CREATED_REWARD, "投票作成報酬", undefined, postId, {
      oncePerRelated: true,
      dailyCap: 3,
      locked: true,
    });
  }
}

// いいね受領: 1 MSC（同一相手×同一投稿で1回、1日10件まで）＋節目ボーナス（送金不可）
export async function rewardLikeReceived(authorId: number, likerId: number, postId: number, likesCountAfter: number): Promise<void> {
  await grant(authorId, COIN_REWARDS.RECEIVED_LIKE, TRANSACTION_TYPES.LIKE_REWARD, "いいね報酬", likerId, postId, {
    oncePerRelated: true,
    dailyCap: 10,
  });
  const milestones = [
    { threshold: 1, type: TRANSACTION_TYPES.FIRST_LIKE_BONUS, amount: COIN_REWARDS.FIRST_LIKE, description: "初いいねボーナス" },
    { threshold: 10, type: TRANSACTION_TYPES.VIRAL_POST_BONUS, amount: COIN_REWARDS.VIRAL_POST_10, description: "10いいね達成ボーナス" },
    { threshold: 50, type: "viral_50_bonus", amount: COIN_REWARDS.VIRAL_POST_50, description: "50いいね達成ボーナス" },
    { threshold: 100, type: "viral_100_bonus", amount: COIN_REWARDS.VIRAL_POST_100, description: "100いいね達成ボーナス" },
  ];
  for (const m of milestones) {
    if (likesCountAfter >= m.threshold) {
      await grant(authorId, m.amount, m.type, m.description, undefined, postId, { oncePerRelated: true, locked: true });
    }
  }
}

// リポスト受領: 2 MSC（同一相手×同一投稿で1回、1日10件まで）
export async function rewardRepostReceived(authorId: number, reposterId: number, postId: number): Promise<void> {
  await grant(authorId, COIN_REWARDS.RECEIVED_RETWEET, TRANSACTION_TYPES.RETWEET_REWARD, "リポスト報酬", reposterId, postId, {
    oncePerRelated: true,
    dailyCap: 10,
  });
}

// コメント／返信受領: 2 MSC（1日10件まで、同一相手からは1日1回まで）
export async function rewardCommentReceived(authorId: number, commenterId: number, postId: number): Promise<void> {
  await grant(authorId, COIN_REWARDS.RECEIVED_COMMENT, TRANSACTION_TYPES.COMMENT_REWARD, "コメント報酬", commenterId, postId, {
    dailyCap: 10,
    oncePerRelatedUserToday: true,
  });
}

// フォロー: された側3 MSC（1日10件まで）・した側1 MSC（送金不可残高）。同一ペアで初回のみ
export async function rewardFollow(followerId: number, targetId: number): Promise<void> {
  const already = await hasReceivedReward(followerId, TRANSACTION_TYPES.FOLLOWING_REWARD, targetId).catch(() => true);
  if (already) return;
  await grant(targetId, COIN_REWARDS.RECEIVED_FOLLOW, TRANSACTION_TYPES.FOLLOW_REWARD, "フォロー報酬", followerId, undefined, {
    oncePerRelated: true,
    dailyCap: 10,
  });
  await grant(followerId, COIN_REWARDS.FOLLOW_USER, TRANSACTION_TYPES.FOLLOWING_REWARD, "フォロー報酬", targetId, undefined, {
    oncePerRelated: true,
    locked: true,
  });
}
