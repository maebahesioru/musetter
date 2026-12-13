import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { parseStrictId } from "@/lib/queryParams";
import { deleteUploadIfUnused } from "@/lib/uploadCleanup";

// グループ会話から退出する。最後の1人が退出したら会話とメッセージを削除する。
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const conversationId = parseStrictId(id);
    if (conversationId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    const body = await readJsonSafe(request);
    const userId = Number(body.userId);
    if (!userId || userId !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const db = await getDb();
    const conversation = db.exec("SELECT is_group FROM conversations WHERE id = ?", [conversationId]);
    if (conversation.length === 0 || conversation[0].values.length === 0) {
      return NextResponse.json({ error: "会話が見つかりません" }, { status: 404 });
    }
    if (Number(conversation[0].values[0][0]) !== 1) {
      return NextResponse.json({ error: "グループ会話のみ退出できます" }, { status: 400 });
    }

    const member = db.exec(
      "SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ? LIMIT 1",
      [conversationId, userId]
    );
    if (member.length === 0 || member[0].values.length === 0) {
      return NextResponse.json({ error: "この会話に参加していません" }, { status: 403 });
    }

    db.run(
      "DELETE FROM conversation_participants WHERE conversation_id = ? AND user_id = ?",
      [conversationId, userId]
    );

    // 退出者のリアクションは残存させない（非参加者になったユーザーの反応を残りメンバーに見せない）
    db.run(
      "DELETE FROM message_reactions WHERE user_id = ? AND message_id IN (SELECT id FROM messages WHERE conversation_id = ?)",
      [userId, conversationId]
    );

    const remaining = db.exec(
      "SELECT COUNT(*) FROM conversation_participants WHERE conversation_id = ?",
      [conversationId]
    );
    const remainingCount = remaining.length > 0 ? Number(remaining[0].values[0][0]) : 0;
    const conversationDeleted = remainingCount === 0;
    if (!conversationDeleted) {
      // メンバー構成の変化は会話の更新として一覧の並び順へ反映する
      db.run("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", [conversationId]);
    }
    let convImageUrls: string[] = [];
    if (conversationDeleted) {
      const convImages = db.exec(
        "SELECT image_url FROM messages WHERE conversation_id = ? AND image_url IS NOT NULL AND image_url <> ''",
        [conversationId]
      );
      convImageUrls = convImages.length > 0 ? convImages[0].values.map((v) => String(v[0])) : [];
      db.run(
        "DELETE FROM message_reactions WHERE message_id IN (SELECT id FROM messages WHERE conversation_id = ?)",
        [conversationId]
      );
      db.run("DELETE FROM messages WHERE conversation_id = ?", [conversationId]);
      db.run("DELETE FROM conversations WHERE id = ?", [conversationId]);
    }

    await saveDb();

    // 参照が無くなった添付画像の実ファイルを掃除する
    for (const url of convImageUrls) {
      await deleteUploadIfUnused(db, url);
    }

    return NextResponse.json({ success: true, conversationDeleted });
  } catch (error) {
    console.error("Leave conversation error:", error);
    return NextResponse.json({ error: "会話からの退出に失敗しました" }, { status: 500 });
  }
}
