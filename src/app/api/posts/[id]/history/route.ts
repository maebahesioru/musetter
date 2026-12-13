import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { parseStrictId } from "@/lib/queryParams";

// 投稿の編集履歴を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = parseStrictId(id);

    if (postId === null) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    // 非公開アカウント・ブロック関係の投稿は編集履歴も見せない
    const { getPostVisibility } = await import("@/lib/privacy");
    const visibility = await getPostVisibility(request, postId);
    if (!visibility.exists || !visibility.visible) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const db = await getDb();
    const result = db.exec(
      `SELECT id, content, edited_at 
       FROM post_edit_history 
       WHERE post_id = ? 
       ORDER BY edited_at DESC`,
      [postId]
    );

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const history = result[0].values.map((row) => ({
      id: row[0] as number,
      content: row[1] as string,
      edited_at: row[2] as string,
    }));

    return NextResponse.json(history);
  } catch (error) {
    console.error("Failed to get edit history:", error);
    return NextResponse.json({ error: "Failed to get edit history" }, { status: 500 });
  }
}
