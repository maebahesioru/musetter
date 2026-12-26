import { deleteUnusedUploads, purgeConversations } from "@/lib/cleanup";
import { act, fail, listOf, need, run, saveDb, val } from "@/lib/open";

export const POST = act(
  "Leave conversation error:",
  (u, { userId }, { p }) => {
    const id = listOf(p);
    need(Number(userId) === u, "Unauthorized", 403);
    need(
      (val("SELECT is_group FROM conversations WHERE id = ?", id) ??
        fail("会話が見つかりません", 404)) === 1,
      "グループ会話のみ退出できます",
    );
    need(
      val(
        "DELETE FROM conversation_participants WHERE conversation_id = ? AND user_id = ? RETURNING user_id",
        id,
        u,
      ),
      "この会話に参加していません",
      403,
    );
    const conversationDeleted = !val(
        "SELECT 1 FROM conversation_participants WHERE conversation_id = ?",
        id,
      ),
      images = conversationDeleted ? purgeConversations("= " + id) : [];
    if (!conversationDeleted) {
      run(
        "DELETE FROM message_reactions WHERE message_id IN (SELECT id FROM messages WHERE conversation_id = ?) AND user_id = ?",
        id,
        u,
      );
      run("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", id);
    }
    saveDb();
    deleteUnusedUploads(images);
    return { success: true, conversationDeleted };
  },
  "会話からの退出に失敗しました",
);
