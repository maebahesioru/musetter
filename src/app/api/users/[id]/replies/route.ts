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
    if (!(await canViewUserContent(viewerId, userId))) {
      return NextResponse.json({ error: "このアカウントは非公開です" }, { status: 403 });
    }

    // ブロック関係にある相手の返信一覧は見せない
    if (viewerId !== null && (await isBlockedBetween(viewerId, userId))) {
      return NextResponse.json({ error: "このアカウントは表示できません" }, { status: 403 });
    }

    const db = await getDb();

    const { searchParams } = new URL(request.url);
    const limit = parseBoundedInt(searchParams.get("limit"), 500, 1, 500);
    const offset = parseBoundedInt(searchParams.get("offset"), 0, 0, 1000000);

    // ユーザーの返信を取得（親投稿の情報も含む）
    // 返信先の投稿主が非公開アカウント／ブロック相手なら、返信本文も見せない。
    // LIMIT 後に捨てるとページ枠を消費するため SQL の WHERE で先に除外する。
    const viewerKey = viewerId ?? 0;
    const blockedUserIds = viewerId ? await getBlockRelatedUserIds(viewerId) : [];
    let query = `
      SELECT 
        c.id,
        c.post_id,
        c.user_id,
        c.content,
        c.image_url,
        c.created_at,
        c.likes_count,
        c.dislikes_count,
        c.retweets_count,
        c.views_count,
        u.username,
        u.display_name,
        u.avatar_url,
        p.id as parent_id,
        p.user_id as parent_user_id,
        p.content as parent_content,
        p.image_url as parent_image_url,
        p.image_alt as parent_image_alt,
        p.created_at as parent_created_at,
        p.likes_count as parent_likes_count,
        p.comments_count as parent_comments_count,
        p.views_count as parent_views_count,
        p.retweets_count as parent_retweets_count,
        pu.username as parent_username,
        pu.display_name as parent_display_name,
        pu.avatar_url as parent_avatar_url
      FROM comments c
      JOIN users u ON c.user_id = u.id
      JOIN posts p ON c.post_id = p.id
      JOIN users pu ON p.user_id = pu.id
      WHERE c.user_id = ?
        AND (p.is_published = 1 OR p.is_published IS NULL)
        AND (pu.is_private = 0 OR pu.is_private IS NULL OR pu.id = ? OR EXISTS (
          SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = pu.id
        ))`;
    const sqlParams: number[] = [userId, viewerKey, viewerKey];
    if (blockedUserIds.length > 0) {
      query += ` AND pu.id NOT IN (${blockedUserIds.map(() => '?').join(',')})`;
      sqlParams.push(...blockedUserIds);
    }
    query += ' ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ?';
    sqlParams.push(limit, offset);
    const result = db.exec(query, sqlParams);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const replies = result[0].values.map((row: unknown[]) => {
      const obj: Record<string, unknown> = {};
      columns.forEach((col: string, idx: number) => {
        obj[col] = row[idx];
      });

      return {
        id: obj.id,
        post_id: obj.post_id,
        user_id: obj.user_id,
        content: obj.content,
        image_url: obj.image_url ?? null,
        created_at: obj.created_at,
        likes_count: obj.likes_count || 0,
        dislikes_count: obj.dislikes_count || 0,
        retweets_count: obj.retweets_count || 0,
        views_count: obj.views_count || 0,
        username: obj.username,
        display_name: obj.display_name,
        avatar_url: obj.avatar_url,
        parent_post: {
          id: obj.parent_id,
          user_id: obj.parent_user_id,
          content: obj.parent_content,
          image_url: obj.parent_image_url,
          image_alt: obj.parent_image_alt,
          created_at: obj.parent_created_at,
          likes_count: obj.parent_likes_count || 0,
          comments_count: obj.parent_comments_count || 0,
          views_count: obj.parent_views_count || 0,
          retweets_count: obj.parent_retweets_count || 0,
          username: obj.parent_username,
          display_name: obj.parent_display_name,
          avatar_url: obj.parent_avatar_url,
        },
      };
    });

    return NextResponse.json(replies);
  } catch (error) {
    console.error("Get user replies error:", error);
    return NextResponse.json({ error: "Failed to get replies" }, { status: 500 });
  }
}
