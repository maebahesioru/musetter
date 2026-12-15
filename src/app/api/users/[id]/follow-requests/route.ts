import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import {
  sendFollowRequest,
  approveFollowRequest,
  rejectFollowRequest,
  getPendingFollowRequests,
  getFollowRequestStatus,
  isUserPrivate,
  followUser,
} from "@/lib/models/follow";
import { getUserById } from "@/lib/models/user";
import { createNotification } from "@/lib/models/notification";
import { getDb } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";
import { parseStrictId } from "@/lib/queryParams";

// フォローリクエスト一覧を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const userId = parseStrictId(id);

    if (userId === null) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // 自分のフォローリクエストのみ取得可能
    if (authUser.userId !== userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const requests = await getPendingFollowRequests(userId);

    // リクエスト者の情報を取得
    const db = await getDb();
    const requestsWithUsers = await Promise.all(
      requests.map(async (req) => {
        const user = await getUserById(req.requester_id);
        return {
          ...req,
          user: user
            ? {
                id: user.id,
                username: user.username,
                display_name: user.display_name,
                avatar_url: user.avatar_url,
                bio: user.bio,
              }
            : null,
        };
      })
    );

    return NextResponse.json(requestsWithUsers.filter((r) => r.user));
  } catch (error) {
    console.error("Failed to get follow requests:", error);
    return NextResponse.json({ error: "Failed to get follow requests" }, { status: 500 });
  }
}

// フォローリクエストを送信
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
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

    // レート制限チェック（/api/users/[id]/follow と同一のプリセット）
    const rateLimit = checkRateLimit(`follow:${authUser.userId}`, rateLimitPresets.engagement);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "操作が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    // 認証済みユーザーのIDを使用（クライアントからのrequesterIdは無視）
    const requesterId = authUser.userId;

    // 自分自身をフォローできない
    if (requesterId === targetUserId) {
      return NextResponse.json({ error: "自分自身をフォローすることはできません" }, { status: 400 });
    }

    // ターゲットユーザーが存在するか確認
    const targetUser = await getUserById(targetUserId);
    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // ブロック関係にある場合はリクエストを送れない（/api/users/[id]/follow と同じ扱い）
    const { isBlockedBetween, isSuspendedUser } = await import("@/lib/privacy");
    if (await isSuspendedUser(targetUserId)) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (await isBlockedBetween(requesterId, targetUserId)) {
      return NextResponse.json({ error: "ブロック関係にあるためフォローできません" }, { status: 403 });
    }

    // ターゲットが非公開アカウントかチェック
    const isPrivate = await isUserPrivate(targetUserId);

    if (isPrivate) {
      // 非公開の場合はリクエストを送信
      await sendFollowRequest(requesterId, targetUserId);
      // 通知を送る
      await createNotification(targetUserId, requesterId, "follow");
      return NextResponse.json({ success: true, status: "pending" });
    } else {
      // 公開アカウントの場合は直接フォロー
      await followUser(requesterId, targetUserId);
      await createNotification(targetUserId, requesterId, "follow");
      return NextResponse.json({ success: true, status: "following" });
    }
  } catch (error) {
    console.error("Failed to send follow request:", error);
    return NextResponse.json({ error: "フォローリクエストの処理に失敗しました" }, { status: 500 });
  }
}

// フォローリクエストを承認/拒否
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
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

    // 自分宛てのリクエストのみ承認/拒否可能
    if (authUser.userId !== targetUserId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await readJsonSafe(request);
    const { requesterId, action } = body;

    if (!requesterId || !action) {
      return NextResponse.json({ error: "Requester ID and action are required" }, { status: 400 });
    }

    // requesterIdの検証
    if (typeof requesterId !== "number" || requesterId <= 0) {
      return NextResponse.json({ error: "Invalid requester ID" }, { status: 400 });
    }

    if (action === "approve") {
      const approved = await approveFollowRequest(requesterId, targetUserId);
      if (!approved) {
        return NextResponse.json(
          { error: "保留中のフォローリクエストが見つかりません" },
          { status: 404 }
        );
      }
      // フォロー承認通知を送る
      await createNotification(requesterId, targetUserId, "follow");
      return NextResponse.json({ success: true, action: "approved" });
    } else if (action === "reject") {
      await rejectFollowRequest(requesterId, targetUserId);
      return NextResponse.json({ success: true, action: "rejected" });
    } else {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
  } catch (error) {
    console.error("Failed to process follow request:", error);
    return NextResponse.json({ error: "Failed to process follow request" }, { status: 500 });
  }
}
