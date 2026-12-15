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

    // 非公開アカウントの一覧はフォロワー以外に見せない
    const viewerId = await getViewerId(request);
    if (viewerId !== null && (await isBlockedBetween(viewerId, userId))) {
      return NextResponse.json({ error: "このアカウントは表示できません" }, { status: 403 });
    }
    if (!(await canViewUserContent(viewerId, userId))) {
      return NextResponse.json({ error: "このアカウントは非公開です" }, { status: 403 });
    }

    const db = await getDb();

    const { searchParams } = new URL(request.url);
    const limit = parseBoundedInt(searchParams.get("limit"), 500, 1, 500);
    const offset = parseBoundedInt(searchParams.get("offset"), 0, 0, 1000000);

    // ユーザーがいいねした投稿を取得。投稿主が非公開アカウント／ブロック相手の場合は
    // LIMIT 後に捨てるとページ枠を消費するため、SQL の WHERE で先に除外する。
    const viewerKey = viewerId ?? 0;
    const blockedUserIds = viewerId ? await getBlockRelatedUserIds(viewerId) : [];
    let query = `
      SELECT 
        p.id,
        p.user_id,
        p.content,
        p.image_url,
        p.image_alt,
        p.created_at,
        p.likes_count,
        p.comments_count,
        p.views_count,
        p.retweets_count,
        p.quote_post_id,
        u.username,
        u.display_name,
        u.avatar_url
      FROM likes l
      JOIN posts p ON l.post_id = p.id
      JOIN users u ON p.user_id = u.id
      WHERE l.user_id = ?
        AND (p.is_published = 1 OR p.is_published IS NULL)
        AND (u.is_private = 0 OR u.is_private IS NULL OR u.id = ? OR EXISTS (
          SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id
        ))`;
    const sqlParams: number[] = [userId, viewerKey, viewerKey];
    if (blockedUserIds.length > 0) {
      query += ` AND u.id NOT IN (${blockedUserIds.map(() => '?').join(',')})`;
      sqlParams.push(...blockedUserIds);
    }
    query += ' ORDER BY l.created_at DESC, p.id DESC LIMIT ? OFFSET ?';
    sqlParams.push(limit, offset);
    const result = db.exec(query, sqlParams);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const posts = result[0].values.map((row: unknown[]) => {
      const obj: Record<string, unknown> = {};
      columns.forEach((col: string, idx: number) => {
        obj[col] = row[idx];
      });
      return obj;
    });

    return NextResponse.json(posts);
  } catch (error) {
    console.error("Get user likes error:", error);
    return NextResponse.json({ error: "Failed to get likes" }, { status: 500 });
  }
}
