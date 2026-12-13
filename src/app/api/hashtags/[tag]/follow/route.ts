import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireSelf } from "@/lib/middleware/selfAuth";
import { requireCSRF } from "@/lib/middleware/auth";
import { safeDecodeURIComponent } from "@/lib/utils/decode";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";

// ハッシュタグのフォロー状態を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ tag: string }> }
) {
  try {
    const { tag } = await params;
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json({ isFollowing: false });
    }

    const db = await getDb();
    const decodedTag = safeDecodeURIComponent(tag).toLowerCase();

    const result = db.exec(
      "SELECT id FROM hashtag_follows WHERE user_id = ? AND hashtag = ?",
      [parseInt(userId), decodedTag]
    );

    return NextResponse.json({
      isFollowing: result.length > 0 && result[0].values.length > 0,
    });
  } catch (error) {
    console.error("Get hashtag follow error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// ハッシュタグをフォロー
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ tag: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    const { tag } = await params;
    const body = await readJsonSafe(request);
    const { userId } = body;
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json(
        { error: "ユーザーIDが必要です" },
        { status: 400 }
      );
    }

    const db = await getDb();
    const decodedTag = safeDecodeURIComponent(tag).toLowerCase();

    // 既にフォローしているか確認
    const existing = db.exec(
      "SELECT id FROM hashtag_follows WHERE user_id = ? AND hashtag = ?",
      [userId, decodedTag]
    );

    if (existing.length > 0 && existing[0].values.length > 0) {
      return NextResponse.json(
        { error: "既にフォローしています" },
        { status: 400 }
      );
    }

    // フォローを追加
    db.run(
      "INSERT INTO hashtag_follows (user_id, hashtag) VALUES (?, ?)",
      [userId, decodedTag]
    );
    await saveDb();

    return NextResponse.json({
      message: "ハッシュタグをフォローしました",
      isFollowing: true,
    });
  } catch (error) {
    console.error("Follow hashtag error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// ハッシュタグのフォローを解除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ tag: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    const { tag } = await params;
    const body = await readJsonSafe(request);
    const { userId } = body;
    { const deny = await requireSelf(request, userId); if (deny) return deny; }

    if (!userId) {
      return NextResponse.json(
        { error: "ユーザーIDが必要です" },
        { status: 400 }
      );
    }

    const db = await getDb();
    const decodedTag = safeDecodeURIComponent(tag).toLowerCase();

    db.run(
      "DELETE FROM hashtag_follows WHERE user_id = ? AND hashtag = ?",
      [userId, decodedTag]
    );
    await saveDb();

    return NextResponse.json({
      message: "ハッシュタグのフォローを解除しました",
      isFollowing: false,
    });
  } catch (error) {
    console.error("Unfollow hashtag error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
