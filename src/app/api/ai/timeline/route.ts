import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { getAllPosts } from "@/lib/models/post";
import { withBadges } from "@/lib/aiSerialize";

// タイムライン取得。filter=all|following|list(list_id)|hashtags
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const limit = clampLimit(searchParams.get("limit"), 20, 100);
  const offset = clampOffset(searchParams.get("offset"));
  const filter = searchParams.get("filter") || "all";
  let followingUserIds: number[] | undefined;
  if (filter === "following" || filter === "list" || filter === "hashtags") {
    const db = await getDb();
    if (filter === "following") {
      const result = db.exec("SELECT following_id FROM follows WHERE follower_id = ?", [auth.userId]);
      followingUserIds = [auth.userId, ...(result.length ? result[0].values.map((r) => Number(r[0])) : [])];
    } else if (filter === "list") {
      const listId = Number(searchParams.get("list_id")) || 0;
      const result = db.exec("SELECT user_id FROM list_members WHERE list_id = ?", [listId]);
      followingUserIds = result.length ? result[0].values.map((r) => Number(r[0])) : [];
      if (!followingUserIds.length) return NextResponse.json({ posts: [], limit, offset, filter });
    } else {
      // フォロー中ハッシュタグを含む投稿だけ（本文マッチで後段フィルタ）
      const tags = db.exec("SELECT hashtag FROM hashtag_follows WHERE user_id = ?", [auth.userId]);
      const tagList = tags.length ? tags[0].values.map((r) => String(r[0]).toLowerCase()) : [];
      if (!tagList.length) return NextResponse.json({ posts: [], limit, offset, filter });
      const all = await getAllPosts({ limit: 500, offset: 0 });
      const filtered = all.filter((post) => tagList.some((t) => post.content.toLowerCase().includes("#" + t)));
      return NextResponse.json({ posts: await withBadges(filtered.slice(offset, offset + limit)), limit, offset, filter });
    }
  }
  const posts = await getAllPosts({ limit, offset, followingUserIds });
  return NextResponse.json({ posts: await withBadges(posts), limit, offset, filter });
}
