import { NextRequest, NextResponse } from "next/server";
import { followUser, unfollowUser, isFollowing, getFollowStats } from "@/lib/models/follow";
import { getUserById } from "@/lib/models/user";
import { createNotification } from "@/lib/models/notification";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";
import { parseStrictId } from "@/lib/queryParams";
import { getViewerId } from "@/lib/privacy";
import { acquireKeyedLock, rewardLockKey } from "@/lib/locks";

// フォロー状態を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const targetUserId = parseStrictId(id);
    
    if (targetUserId === null) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // 閲覧者はトークンから解決する。クエリの currentUserId は信用しない。
    const viewerId = await getViewerId(request);
    
    // フォロー統計を取得
    const stats = await getFollowStats(targetUserId);
    
    // 現在のユーザーがフォローしているかチェック
    let isFollowingUser = false;
    let isFollowedByUser = false;
    if (viewerId !== null) {
      isFollowingUser = await isFollowing(viewerId, targetUserId);
      // 相手が自分をフォローしているかチェック
      isFollowedByUser = await isFollowing(targetUserId, viewerId);
    }

    return NextResponse.json({
      ...stats,
      isFollowing: isFollowingUser,
      isFollowedBy: isFollowedByUser,
    });
  } catch (error) {
    console.error("Failed to get follow status:", error);
    return NextResponse.json({ error: "Failed to get follow status" }, { status: 500 });
  }
}

// フォローする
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
      console.log("Follow API: 認証失敗 - トークンなしまたは無効");
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const targetUserId = parseStrictId(id);
    
    if (targetUserId === null) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // レート制限チェック
    const rateLimit = checkRateLimit(`follow:${authUser.userId}`, rateLimitPresets.engagement);
    if (!rateLimit.allowed) {
      console.log("Follow API: レート制限 - userId:", authUser.userId);
      return NextResponse.json(
        { error: "操作が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    // 認証済みユーザーのIDを使用
    const followerId = authUser.userId;

    // ターゲットユーザーが存在するか確認
    const targetUser = await getUserById(targetUserId);
    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // 自分自身をフォローしようとした場合はエラー
    if (followerId === targetUserId) {
      return NextResponse.json({ error: "自分自身をフォローすることはできません" }, { status: 400 });
    }

    // 停止中のアカウントは存在を伏せてフォローできない
    const { isBlockedBetween, isSuspendedUser } = await import("@/lib/privacy");
    if (await isSuspendedUser(targetUserId)) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    // ブロック関係にある場合はフォローできない
    if (await isBlockedBetween(followerId, targetUserId)) {
      return NextResponse.json({ error: "ブロック関係にあるためフォローできません" }, { status: 403 });
    }

    // 非公開アカウントはフォローリクエストとして扱う
    // 注意: getUserById は PUBLIC_COLUMNS のみ返すため is_private を含まない。
    // ここで targetUser.is_private を見ると常に undefined になり鍵アカ判定が効かない。
    const { isPrivateUser } = await import("@/lib/privacy");
    if (await isPrivateUser(targetUserId)) {
      const { sendFollowRequest } = await import("@/lib/models/follow");
      // 送信できたときだけ通知を作る。既に保留中の場合は INSERT が UNIQUE 制約で
      // 失敗するが、以前は戻り値を見ずに成功応答と通知を返していた。
      const sent = await sendFollowRequest(followerId, targetUserId);
      if (sent) {
        await createNotification(targetUserId, followerId, "follow");
      }
      return NextResponse.json({
        success: true,
        status: "pending",
        isFollowing: false,
        message: sent
          ? "フォローリクエストを送信しました"
          : "既にフォローリクエストを送信済みです",
      });
    }

    const result = await followUser(followerId, targetUserId);
    console.log("Follow API: followUser result:", result, "follower:", followerId, "target:", targetUserId);
    
    if (!result) {
      // 既にフォロー済みの場合
      const stats = await getFollowStats(targetUserId);
      return NextResponse.json({
        success: true,
        ...stats,
        isFollowing: true,
        message: "既にフォロー済みです"
      });
    }
    
    // フォロー通知を送る
    await createNotification(targetUserId, followerId, "follow");
    
    // コイン報酬を付与（初回フォロー時のみ - 過去にフォローしたことがあるかチェック）
    // 受取人は双方なので正規キーをID順に両方取る（AI経路と共通・デッドロック回避）
    const rewardLockIds = [followerId, targetUserId].sort((x, y) => x - y);
    const releaseRewardLock1 = await acquireKeyedLock(rewardLockKey(rewardLockIds[0]));
    const releaseRewardLock2 = rewardLockIds[1] !== rewardLockIds[0]
      ? await acquireKeyedLock(rewardLockKey(rewardLockIds[1])) : null;
    try {
      const { addCoins, hasReceivedReward, getTodayRewardCount } = await import('@/lib/models/wallet');
      const { COIN_REWARDS, TRANSACTION_TYPES } = await import('@/lib/db/schema-economy');
      
      // 過去にこのユーザーをフォローして報酬を受け取ったことがあるかチェック
      const alreadyRewarded = await hasReceivedReward(followerId, TRANSACTION_TYPES.FOLLOWING_REWARD, targetUserId);
      
      if (!alreadyRewarded) {
        // フォローされた人に報酬（1日10件まで）
        if ((await getTodayRewardCount(targetUserId, TRANSACTION_TYPES.FOLLOW_REWARD)) < 10) {
          await addCoins(targetUserId, COIN_REWARDS.RECEIVED_FOLLOW, TRANSACTION_TYPES.FOLLOW_REWARD, 'フォロー報酬', followerId);
        }

        // フォローした人にも報酬（送金不可残高）
        await addCoins(followerId, COIN_REWARDS.FOLLOW_USER, TRANSACTION_TYPES.FOLLOWING_REWARD, 'フォロー報酬', targetUserId, undefined, { locked: true });
      }
    } catch (e) {
      console.error('Failed to add follow reward:', e);
    } finally {
      releaseRewardLock2?.();
      releaseRewardLock1();
    }
    
    const stats = await getFollowStats(targetUserId);

    return NextResponse.json({
      success: true,
      ...stats,
      isFollowing: true,
    });
  } catch (error) {
    console.error("Failed to follow user:", error);
    return NextResponse.json({ error: "フォロー処理に失敗しました" }, { status: 500 });
  }
}

// フォロー解除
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
    const targetUserId = parseStrictId(id);
    
    if (targetUserId === null) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // 認証済みユーザーのIDを使用
    const followerId = authUser.userId;

    await unfollowUser(followerId, targetUserId);
    // 保留中のフォローリクエストも取り消す
    try {
      const { rejectFollowRequest } = await import("@/lib/models/follow");
      await rejectFollowRequest(followerId, targetUserId);
    } catch { /* ignore */ }
    const stats = await getFollowStats(targetUserId);

    return NextResponse.json({
      success: true,
      ...stats,
      isFollowing: false,
    });
  } catch (error) {
    console.error("Failed to unfollow user:", error);
    return NextResponse.json({ error: "Failed to unfollow user" }, { status: 500 });
  }
}
