import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { getAllPosts } from "@/lib/models/post";
import { withBadges } from "@/lib/aiSerialize";

// タイムライン取得。filter=all（全体）| following（フォロー中＋自分、リポスト含む）
export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const limit = clampLimit(searchParams.get("limit"), 20, 100);
  const offset = clampOffset(searchParams.get("offset"));
  const filter = searchParams.get("filter") || "all";
  let followingUserIds: number[] | undefined;
  if (filter === "following") {
    const db = await getDb();
    const result = db.exec("SELECT following_id FROM follows WHERE follower_id = ?", [auth.userId]);
    followingUserIds = [auth.userId, ...(result.length ? result[0].values.map((r) => Number(r[0])) : [])];
  }
  const posts = await getAllPosts({ limit, offset, followingUserIds });
  return NextResponse.json({ posts: await withBadges(posts), limit, offset, filter });
}
