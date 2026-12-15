import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getViewerId, isBlockedBetween, canViewUserContent, getBlockRelatedUserIds } from "@/lib/privacy";
import { parseStrictId, parseBoundedInt } from "@/lib/queryParams";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const userId = parseStrictId(id);
    if (userId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    // 非公開アカウントの一覧はフォロワー以外に見せない（閲覧者はトークンからのみ判定）
    const viewerId = await getViewerId(request);
    if (viewerId !== null && (await isBlockedBetween(viewerId, userId))) {
      return NextResponse.json({ error: "このアカウントは表示できません" }, { status: 403 });
    }
    if (!(await canViewUserContent(viewerId, userId))) {
      return NextResponse.json({ error: "このアカウントは非公開です" }, { status: 403 });
    }
    const currentUserId = viewerId === null ? null : String(viewerId);

    const db = await getDb();

    const { searchParams } = new URL(request.url);
    const limit = parseBoundedInt(searchParams.get("limit"), 500, 1, 500);
    const offset = parseBoundedInt(searchParams.get("offset"), 0, 0, 1000000);

    // 閲覧者がブロックしている相手（または相手からブロックされている相手）は一覧に出さない
    // LIMIT 後に除外するとブロック相手が枠を消費するため、除外数だけ多めに取得してから切り詰める
    const blockedIds = viewerId === null ? new Set<number>() : new Set(await getBlockRelatedUserIds(viewerId));
    const fetchLimit = offset + limit + blockedIds.size;

    const result = db.exec(`
      SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio
      FROM follows f
      JOIN users u ON f.following_id = u.id
      WHERE f.follower_id = ?
      ORDER BY f.created_at DESC, u.id DESC
      LIMIT ?
    `, [userId, fetchLimit]);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const visibleRows = result[0].values
      .filter((row) => !blockedIds.has(Number(row[0])))
      .slice(offset, offset + limit);

    if (visibleRows.length === 0) {
      return NextResponse.json([]);
    }

    // 現在のユーザーとの相互判定用
    let currentUserFollowingIds = new Set<number | string>();
    let currentUserFollowerIds = new Set<number | string>();
    
    if (currentUserId) {
      const parsedCurrentUserId = parseInt(currentUserId);
      
      // 現在のユーザーがフォローしているユーザー
      const followingResult = db.exec(
        "SELECT following_id FROM follows WHERE follower_id = ?",
        [parsedCurrentUserId]
      );
      currentUserFollowingIds = new Set(
        followingResult.length > 0 ? followingResult[0].values.map((v) => v[0] as number | string) : []
      );
      
      // 現在のユーザーをフォローしているユーザー
      const followerResult = db.exec(
        "SELECT follower_id FROM follows WHERE following_id = ?",
        [parsedCurrentUserId]
      );
      currentUserFollowerIds = new Set(
        followerResult.length > 0 ? followerResult[0].values.map((v) => v[0] as number | string) : []
      );
    }

    const following = visibleRows.map((row) => ({
      id: row[0],
      username: row[1],
      display_name: row[2],
      avatar_url: row[3],
      bio: row[4],
      isFollowing: currentUserFollowingIds.has(row[0] as number | string),
      isMutual: currentUserFollowingIds.has(row[0] as number | string) && currentUserFollowerIds.has(row[0] as number | string),
    }));

    return NextResponse.json(following);
  } catch (error) {
    console.error("Get following error:", error);
    return NextResponse.json({ error: "Failed to get following" }, { status: 500 });
  }
}
