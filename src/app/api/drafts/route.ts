import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getMaxPostLength } from "@/lib/settings";
import { parseStrictId } from "@/lib/queryParams";
import { acquireKeyedLock } from "@/lib/locks";
import { deleteUploadIfUnused } from "@/lib/uploadCleanup";

// 1ユーザーが保持できる下書きの上限（draft_slot_plus 特典時は300件）
const MAX_DRAFTS_PER_USER = 100;

// 下書き一覧を取得
export async function GET(request: NextRequest) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const parsedUserId = parseStrictId(userId);

    // 認証済みユーザーと一致するか確認
    if (parsedUserId === null || parsedUserId !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const db = await getDb();
    const result = db.exec(
      "SELECT * FROM drafts WHERE user_id = ? ORDER BY updated_at DESC",
      [parsedUserId]
    );

    if (result.length === 0) return NextResponse.json([]);

    const columns = result[0].columns;
    const drafts = result[0].values.map((row) => {
      const draft: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        draft[col] = row[idx];
      });
      return draft;
    });

    return NextResponse.json(drafts);
  } catch (error) {
    console.error("Get drafts error:", error);
    return NextResponse.json({ error: "Failed to get drafts" }, { status: 500 });
  }
}

// 下書きを保存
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

    const { userId, content, imageUrl } = await readJsonSafe(request);

    // 認証済みユーザーと一致するか確認
    if (!userId || Number(userId) !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    if (typeof content !== "string" || !content.trim()) {
      return NextResponse.json({ error: "content is required" }, { status: 400 });
    }

    const trimmedContent = content.trim();
    const maxDraftLength = await getMaxPostLength();
    if (trimmedContent.length > maxDraftLength) {
      return NextResponse.json(
        { error: `本文は${maxDraftLength}文字以内で入力してください` },
        { status: 400 }
      );
    }

    // 画像URLはアップロード済みの内部URLのみ許可
    let safeDraftImage: string | null = null;
    if (imageUrl !== undefined && imageUrl !== null && imageUrl !== "") {
      if (typeof imageUrl !== "string") {
        return NextResponse.json({ error: "imageUrl は文字列で指定してください" }, { status: 400 });
      }
      const trimmedImage = imageUrl.trim();
      if (trimmedImage.length > 2048) {
        return NextResponse.json({ error: "画像URLが長すぎます" }, { status: 400 });
      }
      if (!trimmedImage.startsWith("/uploads/") && !trimmedImage.startsWith("/api/uploads/")) {
        return NextResponse.json({ error: "画像URLが不正です" }, { status: 400 });
      }
      safeDraftImage = trimmedImage;
    }

    // 件数確認からINSERTまでを直列化し、並行保存で上限を超えるのを防ぐ
    const releaseLock = await acquireKeyedLock(`draft-create:${authUser.userId}`);
    try {
      const db = await getDb();

      // 下書きの件数上限（DB/ディスク圧迫の防止）
      const countResult = db.exec(
        "SELECT COUNT(*) FROM drafts WHERE user_id = ?",
        [authUser.userId]
      );
      const draftCount = Number(countResult[0]?.values[0]?.[0] ?? 0);
      const { draftLimit } = await import("@/lib/models/shop");
      const maxDrafts = draftLimit(db, authUser.userId) || MAX_DRAFTS_PER_USER;
      if (draftCount >= maxDrafts) {
        return NextResponse.json(
          { error: `下書きは${maxDrafts}件まで保存できます。不要な下書きを削除してください。` },
          { status: 400 }
        );
      }

      db.run(
        "INSERT INTO drafts (user_id, content, image_url) VALUES (?, ?, ?)",
        [authUser.userId, trimmedContent, safeDraftImage]
      );

      const result = db.exec("SELECT last_insert_rowid() as id");
      const draftId = result[0]?.values[0]?.[0] as number;

      await saveDb();

      return NextResponse.json({ id: draftId, message: "Draft saved" });
    } finally {
      releaseLock();
    }
  } catch (error) {
    console.error("Save draft error:", error);
    return NextResponse.json({ error: "Failed to save draft" }, { status: 500 });
  }
}

// 下書きを削除
export async function DELETE(request: NextRequest) {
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

    const { userId, draftId } = await readJsonSafe(request);

    // 認証済みユーザーと一致するか確認
    if (!userId || Number(userId) !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    if (typeof draftId !== "number" || !Number.isInteger(draftId) || draftId <= 0) {
      return NextResponse.json({ error: "draftId が不正です" }, { status: 400 });
    }

    const db = await getDb();

    // 下書きに添付された画像も、他から参照されていなければ実ファイルを消す
    const draftRows = db.exec(
      "SELECT image_url FROM drafts WHERE id = ? AND user_id = ?",
      [draftId, userId]
    );
    const draftImageUrl =
      draftRows.length > 0 && draftRows[0].values.length > 0 && draftRows[0].values[0][0]
        ? String(draftRows[0].values[0][0])
        : null;

    db.run(
      "DELETE FROM drafts WHERE id = ? AND user_id = ?",
      [draftId, userId]
    );

    await saveDb();

    if (draftImageUrl) await deleteUploadIfUnused(db, draftImageUrl);

    return NextResponse.json({ message: "Draft deleted" });
  } catch (error) {
    console.error("Delete draft error:", error);
    return NextResponse.json({ error: "Failed to delete draft" }, { status: 500 });
  }
}
