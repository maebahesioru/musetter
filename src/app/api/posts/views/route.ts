import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { incrementViewsBatch } from "@/lib/models/post";
import { getClientIp } from "@/lib/middleware/auth";
import { checkRateLimit } from "@/lib/rateLimit";
import { isDuplicatePostView, postViewKey } from "@/lib/viewDedupe";
import { getViewerId } from "@/lib/privacy";

// 重複排除は src/lib/viewDedupe.ts の共有インスタンス（詳細GETと同一窓）を使う。

// 複数の投稿のインプレッションを一括で増加
export async function POST(request: NextRequest) {
  try {
    const body = await readJsonSafe(request);
    const { postIds } = body;

    if (!postIds || !Array.isArray(postIds) || postIds.length === 0) {
      return NextResponse.json(
        { error: "postIds array is required" },
        { status: 400 }
      );
    }

    // 無認証で叩けるエンドポイントなので、配列長と要素型をここで締める。
    // 上限が無いと 1 リクエストで大量の UPDATE を強制できてしまう。
    const MAX_VIEW_IDS = 100;
    if (postIds.length > MAX_VIEW_IDS) {
      return NextResponse.json(
        { error: `postIds は ${MAX_VIEW_IDS} 件までです` },
        { status: 400 }
      );
    }

    const ids = postIds.filter(
      (value: unknown): value is number =>
        typeof value === "number" && Number.isInteger(value) && value > 0
    );

    if (ids.length === 0) {
      return NextResponse.json(
        { error: "postIds must be positive integers" },
        { status: 400 }
      );
    }

    // IP ごとのレート制限（無認証で叩けるため、まず回数を抑える）
    const ip = getClientIp(request);
    const limited = checkRateLimit(`postviews:${ip}`, { windowMs: 60 * 1000, maxRequests: 120 });
    if (!limited.allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    // 同一閲覧者 × 同一投稿は一定時間 1 回だけ数える（詳細GETと共有の窓）
    const viewerId = await getViewerId(request);
    const freshIds = ids.filter((id) => !isDuplicatePostView(postViewKey(viewerId, ip, id)));
    let counted = 0;
    if (freshIds.length > 0) {
      counted = await incrementViewsBatch(freshIds, viewerId);
    }

    return NextResponse.json({ success: true, counted });
  } catch (error) {
    console.error("Increment views error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
