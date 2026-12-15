import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { checkRateLimit, rateLimitPresets } from '@/lib/rateLimit';
import { getClientIp } from '@/lib/middleware/auth';
import { getViewerId, getBlockRelatedUserIds } from '@/lib/privacy';
import { parseBoundedInt } from "@/lib/queryParams";

// LIKE句用のエスケープ関数
function escapeLikePattern(str: string): string {
  return str.replace(/[%_\\]/g, '\\$&');
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q');
    const type = searchParams.get('type') || 'top'; // top, latest, accounts, media

    if (!query || query.trim().length === 0) {
      return NextResponse.json({ posts: [], users: [] });
    }

    // レート制限チェック
    const clientIp = getClientIp(request);
    const rateLimit = checkRateLimit(`search:${clientIp}`, rateLimitPresets.search);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "検索が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const db = await getDb();

    // 検索演算子（高度な検索フォームが生成する from:/min_faves:/since:/until:）を解釈する。
    // 以前は演算子ごと LIKE に渡していたため、条件を1つでも付けると常に0件になっていた。
    let filterFrom: string | null = null;
    let filterMinFaves = 0;
    let filterSince: string | null = null;
    let filterUntil: string | null = null;

    const textQuery = query
      .replace(/(?:^|\s)(from|min_faves|since|until):(\S+)/gi, (_m, rawKey: string, rawValue: string) => {
        const key = rawKey.toLowerCase();
        const value = rawValue.trim();
        if (key === "from") {
          filterFrom = value.replace(/^@/, "").toLowerCase();
        } else if (key === "min_faves") {
          const n = parseInt(value, 10);
          if (Number.isFinite(n) && n > 0) filterMinFaves = n;
        } else if (key === "since" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
          filterSince = value;
        } else if (key === "until" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
          filterUntil = value;
        }
        return " ";
      })
      .replace(/\s+/g, " ")
      .trim();

    if (textQuery.length === 0 && !filterFrom && !filterMinFaves && !filterSince && !filterUntil) {
      return NextResponse.json({ posts: [], users: [] });
    }

    // LIKE句の特殊文字をエスケープ
    const escapedQuery = escapeLikePattern(textQuery);
    const userSearchTerm = `%${escapedQuery.toLowerCase()}%`;
    const searchTerm = `%${escapedQuery}%`;

    // 閲覧者とブロック関係の解決はユーザー検索でも使うので先に求める
    const viewerId = await getViewerId(request);
    const blockedIds = viewerId ? new Set(await getBlockRelatedUserIds(viewerId)) : new Set<number>();
    // ミュートした相手は /api/posts と同じく検索結果からも除外する
    // （ブロックと違い相手には通知されないが、閲覧者にとっては非表示が一貫すべき）
    if (viewerId) {
      const mutedResult = db.exec("SELECT muted_user_id FROM user_mutes WHERE user_id = ?", [viewerId]);
      if (mutedResult.length > 0) {
        for (const row of mutedResult[0].values) blockedIds.add(Number(row[0]));
      }
    }

    // ユーザー検索（本文クエリがあるときのみ）
    // 投稿側と同じく、ブロック・ミュート関係の相手と非公開アカウント（非フォロワー）はSQLのLIMIT前に除外する
    const viewerForFilter = viewerId ?? -1;
    const excludedIdList = [...blockedIds]; // ブロック＋ミュート
    const userBlockFilter = excludedIdList.length > 0
      ? `AND id NOT IN (${excludedIdList.map(() => '?').join(',')})`
      : '';
    const users = !textQuery
      ? []
      : await (async () => {
          const usersResult = db.exec(
            `SELECT id, username, display_name, avatar_url, bio
             FROM users
             WHERE (LOWER(username) LIKE ? ESCAPE '\\' OR LOWER(display_name) LIKE ? ESCAPE '\\' OR LOWER(bio) LIKE ? ESCAPE '\\')
               AND COALESCE(is_suspended, 0) = 0
               AND (
                 is_private = 0 OR is_private IS NULL OR id = ?
                 OR EXISTS (
                   SELECT 1 FROM follows f
                   WHERE f.follower_id = ? AND f.following_id = users.id
                 )
               )
               ${userBlockFilter}
             ORDER BY id ASC
             LIMIT ? OFFSET ?`,
            [userSearchTerm, userSearchTerm, userSearchTerm, viewerForFilter, viewerForFilter, ...excludedIdList,
             parseBoundedInt(searchParams.get('users_limit'), 5, 1, 50),
             parseBoundedInt(searchParams.get('users_offset'), 0, 0, 1000000)]
          );
          if (usersResult.length === 0) return [];
          return usersResult[0].values.map((row) => ({
            id: Number(row[0]),
            username: row[1],
            display_name: row[2],
            avatar_url: row[3],
            bio: row[4],
          }));
        })();

    // 投稿検索（本文 + 演算子の絞り込み）
    const postConditions: string[] = ["(p.is_published = 1 OR p.is_published IS NULL)"];
    const postParams: (string | number)[] = [];

    if (textQuery) {
      postConditions.push("p.content LIKE ? ESCAPE '\\'");
      postParams.push(searchTerm);
    }
    if (filterFrom) {
      postConditions.push("u.username = ?");
      postParams.push(filterFrom);
    }
    if (filterMinFaves > 0) {
      postConditions.push("p.likes_count >= ?");
      postParams.push(filterMinFaves);
    }
    if (filterSince) {
      postConditions.push("p.created_at >= ?");
      postParams.push(filterSince);
    }
    if (filterUntil) {
      postConditions.push("p.created_at <= ?");
      postParams.push(filterUntil + " 23:59:59");
    }
    if (type === 'media') {
      postConditions.push("p.image_url IS NOT NULL AND p.image_url != ''");
    }

    // ブロック／ミュート関係と非公開アカウント（非フォロワー）をSQLのLIMIT前に除外する。
    // LIMIT後にfilterすると、非表示の投稿がページ枠を消費して検索結果が痩せる。
    postConditions.push(`(
      u.is_private = 0 OR u.is_private IS NULL OR u.id = ?
      OR EXISTS (
        SELECT 1 FROM follows f
        WHERE f.follower_id = ? AND f.following_id = u.id
      )
    )`);
    postParams.push(viewerForFilter, viewerForFilter);
    // 停止中のアカウントの投稿は検索結果に出さない
    postConditions.push("COALESCE(u.is_suspended, 0) = 0");
    if (excludedIdList.length > 0) {
      postConditions.push(`u.id NOT IN (${excludedIdList.map(() => '?').join(',')})`);
      postParams.push(...excludedIdList);
    }

    let postsQuery = `
      SELECT 
        p.id, p.user_id, p.content, p.image_url, p.image_alt, p.likes_count, 
        p.comments_count, p.views_count, p.retweets_count, p.created_at,
        u.username, u.display_name, u.avatar_url
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE ${postConditions.join(" AND ")}
    `;

    if (type === 'latest') {
      postsQuery += ' ORDER BY p.created_at DESC, p.id DESC';
    } else {
      // top: エンゲージメント順
      postsQuery += ' ORDER BY (p.likes_count + p.retweets_count + p.comments_count) DESC, p.created_at DESC, p.id DESC';
    }

    postsQuery += ' LIMIT ? OFFSET ?';
    postParams.push(
      parseBoundedInt(searchParams.get('limit'), 50, 1, 100),
      parseBoundedInt(searchParams.get('offset'), 0, 0, 1000000));

    const postsResult = db.exec(postsQuery, postParams);

    let posts = postsResult.length > 0
      ? postsResult[0].values.map((row) => ({
          id: row[0],
          user_id: row[1],
          content: row[2],
          image_url: row[3],
          image_alt: row[4],
          likes_count: row[5],
          comments_count: row[6],
          views_count: row[7],
          retweets_count: row[8],
          created_at: row[9],
          username: row[10],
          display_name: row[11],
          avatar_url: row[12],
        }))
      : [];

    // ユーザーのいいね・ブックマーク・リツイート状態を取得
    if (viewerId && posts.length > 0) {
      const postIds = posts.map(p => p.id);
      const placeholders = postIds.map(() => '?').join(',');

      const likesResult = db.exec(
        `SELECT post_id FROM likes WHERE user_id = ? AND post_id IN (${placeholders})`,
        [viewerId, ...postIds]
      );
      const likedPostIds = new Set(
        likesResult.length > 0 ? likesResult[0].values.map(v => v[0]) : []
      );

      const bookmarksResult = db.exec(
        `SELECT post_id FROM bookmarks WHERE user_id = ? AND post_id IN (${placeholders})`,
        [viewerId, ...postIds]
      );
      const bookmarkedPostIds = new Set(
        bookmarksResult.length > 0 ? bookmarksResult[0].values.map(v => v[0]) : []
      );

      const retweetsResult = db.exec(
        `SELECT post_id FROM retweets WHERE user_id = ? AND post_id IN (${placeholders})`,
        [viewerId, ...postIds]
      );
      const retweetedPostIds = new Set(
        retweetsResult.length > 0 ? retweetsResult[0].values.map(v => v[0]) : []
      );

      posts = posts.map(post => ({
        ...post,
        isLiked: likedPostIds.has(post.id),
        isBookmarked: bookmarkedPostIds.has(post.id),
        isRetweeted: retweetedPostIds.has(post.id),
      }));
    }

    return NextResponse.json({ posts, users });
  } catch (error) {
    console.error('Search error:', error);
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
