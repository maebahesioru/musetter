import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { checkRateLimit } from "@/lib/rateLimit";
import { parseBoundedInt } from "@/lib/queryParams";

// 報告を作成
export async function POST(request: NextRequest) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // レート制限（報告は1時間に10回まで）
    const rateLimit = checkRateLimit(`report:${authUser.userId}`, { windowMs: 60 * 60 * 1000, maxRequests: 10 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "報告が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const { reportedUserId, reportedPostId, reason, description } = await readJsonSafe(request);

    // 認証済みユーザーのIDを使用
    const reporterId = authUser.userId;

    if (!reason) {
      return NextResponse.json({ error: "reason is required" }, { status: 400 });
    }

    // 対象IDは正整数のみ許可する（object 等をそのまま SQL にバインドすると 500 になる）
    const normalizeTargetId = (value: unknown): number | null =>
      typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
    const targetUserId = normalizeTargetId(reportedUserId);
    const targetPostId = normalizeTargetId(reportedPostId);
    if (reportedUserId != null && targetUserId === null) {
      return NextResponse.json({ error: "reportedUserId が不正です" }, { status: 400 });
    }
    if (reportedPostId != null && targetPostId === null) {
      return NextResponse.json({ error: "reportedPostId が不正です" }, { status: 400 });
    }

    if (targetUserId === null && targetPostId === null) {
      return NextResponse.json({ error: "reportedUserId or reportedPostId is required" }, { status: 400 });
    }

    const validReasons = [
      "spam",
      "harassment",
      "hate_speech",
      "violence",
      "misinformation",
      "impersonation",
      "other",
    ];

    if (!validReasons.includes(reason)) {
      return NextResponse.json({ error: "Invalid reason" }, { status: 400 });
    }

    const db = await getDb();

    // 対象の実在確認。存在しないIDや自分自身への報告を受け付けると、
    // 管理画面に処理できない幽霊報告が溜まる（実測: reportedUserId=999999 で 200 が返っていた）
    if (targetUserId !== null) {
      if (targetUserId === authUser.userId) {
        return NextResponse.json({ error: "自分自身を報告することはできません" }, { status: 400 });
      }
      const targetUserExists = db.exec("SELECT id FROM users WHERE id = ?", [targetUserId]);
      if (targetUserExists.length === 0 || targetUserExists[0].values.length === 0) {
        return NextResponse.json({ error: "報告対象のユーザーが存在しません" }, { status: 404 });
      }
    }
    if (targetPostId !== null) {
      const targetPostExists = db.exec("SELECT id FROM posts WHERE id = ?", [targetPostId]);
      if (targetPostExists.length === 0 || targetPostExists[0].values.length === 0) {
        return NextResponse.json({ error: "報告対象の投稿が存在しません" }, { status: 404 });
      }
    }

    // 重複報告チェックとINSERTを1文に原子化する（SELECT→INSERTの分離だと将来awaitが挟まった場合に競合する）
    // 対象の種類ごとに重複を判定する（ユーザー報告と投稿報告を混ぜない）
    db.run(`
      INSERT INTO reports (reporter_id, reported_user_id, reported_post_id, reason, description)
      SELECT ?, ?, ?, ?, ?
      WHERE NOT EXISTS (
        SELECT 1 FROM reports
        WHERE reporter_id = ?
        AND ${targetPostId ? "reported_post_id = ?" : "reported_user_id = ?"}
        AND created_at > datetime('now', '-24 hours')
      )
    `, [reporterId, targetUserId, targetPostId, reason, description || null, reporterId, targetPostId ?? targetUserId]);

    if (db.getRowsModified() === 0) {
      return NextResponse.json({ error: "既に報告済みです" }, { status: 400 });
    }

    await saveDb();

    return NextResponse.json({ message: "報告を受け付けました。ご協力ありがとうございます。" });
  } catch (error) {
    console.error("Create report error:", error);
    return NextResponse.json({ error: "Failed to create report" }, { status: 500 });
  }
}

// 管理者チェック（is_adminフラグで検証）
async function isAdmin(userId: number): Promise<boolean> {
  const db = await getDb();
  const result = db.exec(
    "SELECT id FROM users WHERE id = ? AND is_admin = 1",
    [userId]
  );
  return result.length > 0 && result[0].values.length > 0;
}

// 報告一覧を取得（管理者用）
export async function GET(request: NextRequest) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // 管理者チェック
    if (!(await isAdmin(authUser.userId))) {
      return NextResponse.json({ error: "管理者権限が必要です" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "pending";

    const db = await getDb();

    const result = db.exec(`
      SELECT 
        r.*,
        reporter.username as reporter_username,
        reported_user.username as reported_username,
        p.content as post_content
      FROM reports r
      LEFT JOIN users reporter ON r.reporter_id = reporter.id
      LEFT JOIN users reported_user ON r.reported_user_id = reported_user.id
      LEFT JOIN posts p ON r.reported_post_id = p.id
      WHERE r.status = ?
      ORDER BY r.created_at DESC, r.id DESC
      LIMIT ? OFFSET ?
    `, [status,
        parseBoundedInt(searchParams.get("limit"), 100, 1, 200),
        parseBoundedInt(searchParams.get("offset"), 0, 0, 1000000)]);

    if (result.length === 0) return NextResponse.json([]);

    const columns = result[0].columns;
    const reports = result[0].values.map((row) => {
      const report: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        report[col] = row[idx];
      });
      return report;
    });

    return NextResponse.json(reports);
  } catch (error) {
    console.error("Get reports error:", error);
    return NextResponse.json({ error: "Failed to get reports" }, { status: 500 });
  }
}
