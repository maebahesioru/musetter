import { NextRequest, NextResponse } from "next/server";
import {
  addRetweet,
  removeRetweet,
  hasUserRetweeted,
} from "@/lib/models/retweet";
import { createNotification } from "@/lib/models/notification";
import { getDb } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";
import { acquireKeyedLock, rewardLockKey } from "@/lib/locks";

// 数値IDの検証ヘルパー
function validateId(id: string): number | null {
  // parseInt("1.5") は 1 に切り捨てられるため、数字のみを厳格に受け付ける
  if (!/^[0-9]+$/.test(id)) return null;
  const num = Number.parseInt(id, 10);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

// リツイートを追加
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    // 対象が存在しない場合は404（孤児行の作成を防ぐ）
    {
      const { getDb: getDbGuard } = await import("@/lib/db");
      const dbGuard = await getDbGuard();
      const guardResult = dbGuard.exec("SELECT 1 FROM posts WHERE id = ? LIMIT 1", [postId]);
      if (guardResult.length === 0 || guardResult[0].values.length === 0) {
        return NextResponse.json({ error: "Post not found" }, { status: 404 });
      }
    }
    // レート制限チェック
    const rateLimit = checkRateLimit(`retweet:${authUser.userId}`, rateLimitPresets.engagement);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "操作が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;
    // ブロック関係・非公開アカウントの投稿には反応できない
    {
      const { canInteractWithPost } = await import("@/lib/privacy");
      if (!(await canInteractWithPost(userId, postId))) {
        return NextResponse.json({ error: "この投稿には反応できません" }, { status: 403 });
      }
    }

    const success = await addRetweet(userId, postId);

    if (!success) {
      return NextResponse.json({ success: true, retweeted: true, already: true });
    }

    // 投稿者に通知を送る & コイン報酬を付与
    const db = await getDb();
    const postResult = db.exec("SELECT user_id FROM posts WHERE id = ?", [postId]);
    if (postResult.length > 0 && postResult[0].values.length > 0) {
      const postOwnerId = postResult[0].values[0][0] as number;
      await createNotification(postOwnerId, userId, "retweet", postId);
      
      // 投稿者にリツイート報酬を付与（自分自身へのリツイートは除外、同じ投稿への重複報酬も除外）
      if (postOwnerId !== userId) {
        const releaseRetweetRewardLock = await acquireKeyedLock(rewardLockKey(postOwnerId));
        try {
          const { addCoins, hasReceivedReward, getTodayRewardCount } = await import('@/lib/models/wallet');
          const { COIN_REWARDS, TRANSACTION_TYPES } = await import('@/lib/db/schema-economy');
          
          // この投稿に対してこのユーザーからの報酬を既に受け取っていないかチェック
          const alreadyRewarded = await hasReceivedReward(postOwnerId, TRANSACTION_TYPES.RETWEET_REWARD, userId, postId);
          
          if (!alreadyRewarded && (await getTodayRewardCount(postOwnerId, TRANSACTION_TYPES.RETWEET_REWARD)) < 10) {
            await addCoins(postOwnerId, COIN_REWARDS.RECEIVED_RETWEET, TRANSACTION_TYPES.RETWEET_REWARD, 'リツイート報酬', userId, postId);
          }
        } catch (e) {
          console.error('Failed to add retweet reward:', e);
        } finally {
          releaseRetweetRewardLock();
        }
      }
    }

    return NextResponse.json({ success: true, retweeted: true });
  } catch (error) {
    console.error("Retweet error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// リツイートを削除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    const success = await removeRetweet(userId, postId);

    if (!success) {
      return NextResponse.json({ success: true, retweeted: false, already: true });
    }

    return NextResponse.json({ success: true, retweeted: false });
  } catch (error) {
    console.error("Unretweet error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// リツイート状態を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    // 状態はクエリ userId ではなくトークン/Cookie 由来の閲覧者で判定する
    const { getViewerId } = await import("@/lib/privacy");
    const userId = await getViewerId(request);
    if (!userId) {
      return NextResponse.json({ retweeted: false });
    }

    const retweeted = await hasUserRetweeted(userId, postId);

    return NextResponse.json({ retweeted });
  } catch (error) {
    console.error("Get retweet status error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
