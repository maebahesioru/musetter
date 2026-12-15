import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getViewerId, canViewUserContent, getBlockRelatedUserIds } from "@/lib/privacy";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/middleware/auth";
import { parseBoundedInt } from "@/lib/queryParams";

// LIKE のワイルドカード（% _ \）を無効化する
function escapeLikePattern(str: string): string {
  return str.replace(/[%_\\]/g, '\\$&');
}

// ユーザー検索（メンション自動補完用）
export async function GET(request: NextRequest) {
  const clientIp = getClientIp(request);
  const rateLimit = checkRateLimit(`usersearch:${clientIp}`, rateLimitPresets.search);
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: "検索が多すぎます。しばらく待ってから再試行してください。" }, { status: 429 });
  }

  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q");
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "5") || 5, 1), 50);
  const offset = parseBoundedInt(searchParams.get("offset"), 0, 0, 1000000);

  if (!query || query.length < 1) {
    return NextResponse.json([]);
  }

  try {
    const db = await getDb();
    const normalizedQuery = query.toLowerCase();
    const escapedQuery = escapeLikePattern(normalizedQuery);
    const searchTerm = `%${escapedQuery}%`;
    const prefixTerm = `${escapedQuery}%`;

    // ブロック関係（双方向）の相手はメンション候補にも出さない。
    // /api/search 側と同じ扱いに揃える（片方だけ漏れると補完から存在が判る）。
    const viewerId = await getViewerId(request);
    const blockedIds = viewerId ? new Set(await getBlockRelatedUserIds(viewerId)) : new Set<number>();

    // ブロック関係と非公開アカウント（非フォロワー）は SQL の LIMIT 前に除外する。
    // JS 側で後から落とすと、隠れた候補が件数枠を消費して検索結果が痩せる。
    const viewerForFilter = viewerId ?? -1;
    const blockedIdList = [...blockedIds];
    const blockFilter = blockedIdList.length > 0
      ? `AND id NOT IN (${blockedIdList.map(() => '?').join(',')})`
      : '';
    const result = db.exec(
      `SELECT id, username, display_name, avatar_url, is_private
       FROM users
       WHERE (LOWER(username) LIKE ? ESCAPE '\\' OR LOWER(display_name) LIKE ? ESCAPE '\\')
         AND (COALESCE(is_suspended, 0) = 0 OR id = ?)
         AND (
           is_private = 0 OR is_private IS NULL OR id = ?
           OR EXISTS (
             SELECT 1 FROM follows f
             WHERE f.follower_id = ? AND f.following_id = users.id
           )
         )
         ${blockFilter}
       ORDER BY 
         CASE 
           WHEN LOWER(username) = ? THEN 0
           WHEN LOWER(username) LIKE ? ESCAPE '\\' THEN 1
           ELSE 2
         END,
         username, id
       LIMIT ? OFFSET ?`,
      [searchTerm, searchTerm, viewerForFilter, viewerForFilter, viewerForFilter, ...blockedIdList, normalizedQuery, prefixTerm, limit, offset]
    );

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const users: { id: number; username: string; display_name: string; avatar_url: string | null }[] = [];
    for (const row of result[0].values) {
      const id = Number(row[0]);
      if (!Number.isFinite(id) || id <= 0) continue;
      if (blockedIds.has(id)) continue;
      // 非公開アカウントはフォロワー等の閲覧権がある場合のみ候補に残す（公開垢はDB参照なし）
      const isPrivate = Number(row[4]) === 1;
      if (isPrivate && id !== viewerId && !(await canViewUserContent(viewerId, id))) continue;
      users.push({
        id,
        username: row[1] as string,
        display_name: row[2] as string,
        avatar_url: row[3] as string | null,
      });
      if (users.length >= limit) break;
    }

    return NextResponse.json(users);
  } catch (error) {
    console.error("User search error:", error);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
