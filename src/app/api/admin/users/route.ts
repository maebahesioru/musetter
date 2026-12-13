import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import { requireAdmin } from "@/lib/middleware/adminAuth";
import { parseBoundedInt } from "@/lib/queryParams";
import { purgeUserData } from "@/lib/dbCleanup";
import { collectUserUploadUrls, purgeUserUploads } from "@/lib/uploadCleanup";
import { logAdminActivity } from "@/lib/adminActivityLog";
import { hashOpaqueToken } from "@/lib/tokenHash";

// 管理者トークン検証
// ユーザー一覧取得
export async function GET(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    const { searchParams } = new URL(request.url);
    const page = parseBoundedInt(searchParams.get("page"), 1, 1, 1000000);
    const limit = parseBoundedInt(searchParams.get("limit"), 20, 1, 100);
    const search = searchParams.get("search") || "";
    const filter = searchParams.get("filter") || "all"; // all, verified, suspended

    const db = await getDb();
    const offset = (page - 1) * limit;

    let whereClause = "1=1";
    const params: (string | number)[] = [];

    if (search) {
      whereClause += " AND (u.username LIKE ? OR u.display_name LIKE ? OR u.email LIKE ?)";
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    if (filter === "verified") {
      whereClause += " AND v.id IS NOT NULL";
    } else if (filter === "suspended") {
      whereClause += " AND u.is_suspended = 1";
    }

    const countResult = db.exec(
      `SELECT COUNT(*) FROM users u LEFT JOIN user_verifications v ON u.id = v.user_id WHERE ${whereClause}`,
      params
    );
    const totalCount = countResult[0]?.values[0]?.[0] as number || 0;

    const result = db.exec(
      `SELECT 
        u.id, u.username, u.display_name, u.email, u.avatar_url, 
        u.created_at, u.is_private, u.email_verified, u.is_suspended,
        v.verification_type,
        (SELECT COUNT(*) FROM posts WHERE user_id = u.id) as posts_count,
        (SELECT COUNT(*) FROM follows WHERE following_id = u.id) as followers_count
      FROM users u
      LEFT JOIN user_verifications v ON u.id = v.user_id
      WHERE ${whereClause}
      ORDER BY u.created_at DESC, u.id DESC
      LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const users = result.length > 0
      ? result[0].values.map((row) => ({
          id: row[0],
          username: row[1],
          display_name: row[2],
          email: row[3],
          avatar_url: row[4],
          created_at: row[5],
          is_private: row[6],
          email_verified: row[7],
          is_suspended: row[8],
          verification_type: row[9],
          posts_count: row[10],
          followers_count: row[11],
        }))
      : [];

    return NextResponse.json({
      users,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
    });
  } catch (error) {
    console.error("Admin users error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// ユーザー操作（認証バッジ付与、停止など）
export async function PATCH(request: NextRequest) {
  const __deny = await requireAdmin(request);
  if (__deny) return __deny;
  try {
    const body = await readJsonSafe(request);
    const { userId, action, data } = body;

    // userIdの検証
    if (!userId || typeof userId !== "number" || userId <= 0) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // actionの検証
    const validActions = ["verify", "unverify", "suspend", "unsuspend", "delete", "reset_password"];
    if (!action || !validActions.includes(action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    const db = await getDb();

    // 対象ユーザーの存在確認
    const targetUser = db.exec("SELECT id FROM users WHERE id = ?", [userId]);
    if (targetUser.length === 0 || targetUser[0].values.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    switch (action) {
      case "verify": {
        // 認証バッジを付与
        const verificationType = data?.type || "blue";
        db.run(
          `INSERT OR REPLACE INTO user_verifications (user_id, verification_type) VALUES (?, ?)`,
          [userId, verificationType]
        );
        // 公開バッジは users.is_verified を参照するため、管理付与時も同期する
        db.run("UPDATE users SET is_verified = 1 WHERE id = ?", [userId]);
        await saveDb();
        await logAdminActivity("USER_VERIFY", "user", userId, `type=${verificationType}`);
        return NextResponse.json({ success: true, message: "認証バッジを付与しました" });
      }

      case "unverify": {
        // 認証バッジを削除
        db.run("DELETE FROM user_verifications WHERE user_id = ?", [userId]);
        // 購入済みバッジが残っていても、管理解除では公開バッジも必ず外す
        db.run("UPDATE users SET is_verified = 0 WHERE id = ?", [userId]);
        await saveDb();
        await logAdminActivity("USER_UNVERIFY", "user", userId);
        return NextResponse.json({ success: true, message: "認証バッジを削除しました" });
      }

      case "suspend": {
        // アカウント停止
        db.run("UPDATE users SET is_suspended = 1 WHERE id = ?", [userId]);
        await saveDb();
        await logAdminActivity("USER_SUSPEND", "user", userId);
        return NextResponse.json({ success: true, message: "アカウントを停止しました" });
      }

      case "unsuspend": {
        // アカウント停止解除
        db.run("UPDATE users SET is_suspended = 0 WHERE id = ?", [userId]);
        await saveDb();
        await logAdminActivity("USER_UNSUSPEND", "user", userId);
        return NextResponse.json({ success: true, message: "アカウント停止を解除しました" });
      }

      case "delete": {
        // アカウント削除（sql.js では ON DELETE CASCADE が効かないため子データを先に掃除する）
        const uploadUrls = collectUserUploadUrls(db, userId);
        purgeUserData(db, userId);
        db.run("DELETE FROM users WHERE id = ?", [userId]);
        await purgeUserUploads(db, userId, uploadUrls);
        await saveDb();
        await logAdminActivity("USER_DELETE", "user", userId);
        return NextResponse.json({ success: true, message: "アカウントを削除しました" });
      }

      case "reset_password": {
        // メール送信基盤が無いため、再設定トークンを発行してリンクを返す（有効期限1時間）
        const target = db.exec("SELECT id FROM users WHERE id = ?", [userId]);
        if (target.length === 0 || target[0].values.length === 0) {
          return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
        }
        const { randomBytes } = await import("node:crypto");
        const resetToken = "pwr_" + randomBytes(32).toString("hex");
        const expiry = new Date(Date.now() + 60 * 60 * 1000).toISOString();
        db.run("UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE id = ?", [hashOpaqueToken(resetToken), expiry, userId]);
        await saveDb();
        await logAdminActivity("USER_RESET_PASSWORD", "user", userId, "再設定リンクを発行");
        const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://sikotter.hikamers.app";
        return NextResponse.json({
          success: true,
          message: "パスワード再設定リンクを発行しました（有効期限1時間）",
          resetUrl: `${baseUrl}/i/flow/reset-password?token=${resetToken}`,
        });
      }

      default:
        return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
  } catch (error) {
    console.error("Admin user action error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
