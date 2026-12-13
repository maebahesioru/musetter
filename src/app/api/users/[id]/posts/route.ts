import { NextRequest, NextResponse } from 'next/server';
import { getPostsByUserId } from '@/lib/models/post';
import { getDb } from '@/lib/db';
import { getPollsByPostIds } from '@/lib/models/poll';
import { getViewerId, isBlockedBetween, canViewUserContent, stripInvisibleQuotedPosts } from '@/lib/privacy';
import { parseStrictId, parseBoundedInt } from "@/lib/queryParams";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const userId = parseStrictId(id);
    
    if (userId === null) {
      return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
    }
    // 非公開アカウントの投稿はフォロワー以外に見せない
    const viewerId = await getViewerId(request);
    if (viewerId !== null && (await isBlockedBetween(viewerId, userId))) {
      return NextResponse.json({ error: "このアカウントは表示できません" }, { status: 403 });
    }
    if (!(await canViewUserContent(viewerId, userId))) {
      return NextResponse.json({ error: 'このアカウントは非公開です' }, { status: 403 });
    }
    
    const { searchParams } = new URL(request.url);
    const limit = parseBoundedInt(searchParams.get('limit'), 500, 1, 500);
    const offset = parseBoundedInt(searchParams.get('offset'), 0, 0, 10000);
    const posts = await getPostsByUserId(userId, limit, offset);

    // リポスト・引用元の投稿主ごとに可視性を判定する。
    // プロフィール本人が公開でも、鍵アカウントやブロック相手の投稿を
    // リポスト経由で見せてしまわないようにする。
    const visibilityCache = new Map<number, boolean>();
    const visiblePosts: typeof posts = [];
    for (const post of posts) {
      const ownerId = Number(post.user_id);
      let visible = visibilityCache.get(ownerId);
      if (visible === undefined) {
        visible = await canViewUserContent(viewerId, ownerId);
        visibilityCache.set(ownerId, visible);
      }
      if (visible) visiblePosts.push(post);
    }
    await stripInvisibleQuotedPosts(viewerId, visiblePosts);

    const postIds = visiblePosts.map(p => p.id);

    // 投票データを取得
    const pollsMap = await getPollsByPostIds(postIds, viewerId ?? undefined);
    
    // 現在のユーザーのいいね・ブックマーク・リツイート状態を1クエリで取得
    if (viewerId !== null && postIds.length > 0) {
      const db = await getDb();
      const postIdsStr = postIds.map(() => '?').join(',');
      
      const statusResult = db.exec(`
        SELECT 'like' as type, post_id FROM likes WHERE user_id = ? AND post_id IN (${postIdsStr})
        UNION ALL
        SELECT 'bookmark' as type, post_id FROM bookmarks WHERE user_id = ? AND post_id IN (${postIdsStr})
        UNION ALL
        SELECT 'retweet' as type, post_id FROM retweets WHERE user_id = ? AND post_id IN (${postIdsStr})
      `, [viewerId, ...postIds, viewerId, ...postIds, viewerId, ...postIds]);
      
      const likedPostIds = new Set<number>();
      const bookmarkedPostIds = new Set<number>();
      const retweetedPostIds = new Set<number>();
      
      if (statusResult.length > 0) {
        statusResult[0].values.forEach((row: any) => {
          const [type, postId] = row;
          if (type === 'like') likedPostIds.add(postId);
          else if (type === 'bookmark') bookmarkedPostIds.add(postId);
          else if (type === 'retweet') retweetedPostIds.add(postId);
        });
      }
      
      const postsWithStatus = visiblePosts.map(post => ({
        ...post,
        isLiked: likedPostIds.has(post.id),
        isBookmarked: bookmarkedPostIds.has(post.id),
        isRetweeted: retweetedPostIds.has(post.id),
        poll: pollsMap.get(post.id) || null,
      }));
      
      return NextResponse.json(postsWithStatus);
    }
    
    const postsWithPolls = visiblePosts.map(post => ({
      ...post,
      poll: pollsMap.get(post.id) || null,
    }));
    
    return NextResponse.json(postsWithPolls);
  } catch (error) {
    console.error('Error fetching user posts:', error);
    return NextResponse.json({ error: 'Failed to fetch posts' }, { status: 500 });
  }
}
