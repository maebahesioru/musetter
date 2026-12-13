import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";

function validateId(id: string): number | null {
  // parseInt("1.5") は 1 に切り捨てられるため、数字のみを厳格に受け付ける
  if (!/^[0-9]+$/.test(id)) return null;
  const num = Number.parseInt(id, 10);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

// タタナイ状態を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: "Invalid comment ID" }, { status: 400 });
    }

    // 対象が存在しない場合は404（孤児行の作成を防ぐ）
    {
      const { getDb: getDbGuard } = await import("@/lib/db");
      const dbGuard = await getDbGuard();
      const guardResult = dbGuard.exec("SELECT 1 FROM comments WHERE id = ? LIMIT 1", [commentId]);
      if (guardResult.length === 0 || guardResult[0].values.length === 0) {
        return NextResponse.json({ error: "Comment not found" }, { status: 404 });
      }
    }
    // 状態はクエリ userId ではなくトークン/Cookie 由来の閲覧者で判定する
    const { getViewerId } = await import("@/lib/privacy");
    const userId = await getViewerId(request);
    if (!userId) {
      return NextResponse.json({ disliked: false });
    }

    const db = await getDb();
    const result = db.exec(
      "SELECT id FROM comment_dislikes WHERE comment_id = ? AND user_id = ?",
      [commentId, userId]
    );

    return NextResponse.json({ disliked: result.length > 0 && result[0].values.length > 0 });
  } catch (error) {
    console.error("Get comment dislike error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// タタナイを追加
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: "Invalid comment ID" }, { status: 400 });
    }

    const rateLimit = checkRateLimit(`comment-dislike:${authUser.userId}`, rateLimitPresets.engagement);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "操作が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // ブロック・非公開アカウントの相手には反応させない
    {
      const { canInteractWithComment } = await import("@/lib/privacy");
      if (!(await canInteractWithComment(authUser.userId, commentId))) {
        return NextResponse.json({ error: "このコメントには反応できません" }, { status: 403 });
      }
    }

    const userId = authUser.userId;
    const db = await getDb();

    // テーブルが存在しない場合は作成
    db.run(`
      CREATE TABLE IF NOT EXISTS comment_dislikes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        comment_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(comment_id, user_id),
        FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // 既にタタナイしているか確認
    const existing = db.exec(
      "SELECT id FROM comment_dislikes WHERE comment_id = ? AND user_id = ?",
      [commentId, userId]
    );
    if (existing.length > 0 && existing[0].values.length > 0) {
      return NextResponse.json({ success: true, disliked: true, already: true });
    }

    // いいねしている場合は削除
    const likeExists = db.exec(
      "SELECT id FROM comment_likes WHERE comment_id = ? AND user_id = ?",
      [commentId, userId]
    );
    if (likeExists.length > 0 && likeExists[0].values.length > 0) {
      db.run("DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?", [commentId, userId]);
      db.run("UPDATE comments SET likes_count = MAX(0, likes_count - 1) WHERE id = ?", [commentId]);
    }

    // タタナイを追加
    // 対象コメントが存在しない場合は404（孤児行の作成を防ぐ）
    {
      const chk = db.exec('SELECT 1 FROM comments WHERE id = ? LIMIT 1', [commentId]);
      if (chk.length === 0 || chk[0].values.length === 0) {
        return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
      }
    }

    db.run("INSERT INTO comment_dislikes (comment_id, user_id) VALUES (?, ?)", [commentId, userId]);
    db.run("UPDATE comments SET dislikes_count = dislikes_count + 1 WHERE id = ?", [commentId]);

    await saveDb();
    return NextResponse.json({ success: true, disliked: true });
  } catch (error) {
    console.error("Dislike comment error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// タタナイを削除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: "Invalid comment ID" }, { status: 400 });
    }

    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    // ブロック・非公開アカウントの相手には反応させない
    {
      const { canInteractWithComment } = await import("@/lib/privacy");
      if (!(await canInteractWithComment(authUser.userId, commentId))) {
        return NextResponse.json({ error: "このコメントには反応できません" }, { status: 403 });
      }
    }

    const userId = authUser.userId;
    const db = await getDb();

    db.run("DELETE FROM comment_dislikes WHERE comment_id = ? AND user_id = ?", [commentId, userId]);

    // 実際にタタナイが削除された場合だけ件数を減らす（未タタナイの連打で壊れないように）
    if (db.getRowsModified() > 0) {
      db.run("UPDATE comments SET dislikes_count = MAX(0, dislikes_count - 1) WHERE id = ?", [commentId]);
    }

    await saveDb();
    return NextResponse.json({ success: true, disliked: false });
  } catch (error) {
    console.error("Undislike comment error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
