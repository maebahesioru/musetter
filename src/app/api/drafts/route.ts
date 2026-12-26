import { deleteUploadIfUnused } from "@/lib/cleanup";
import { draftLimit } from "@/lib/models/shop";
import { act, api, me, need, rows, run, saveDb, str, val } from "@/lib/open";
import { parseStrictId } from "@/lib/queryParams";
import { getMaxPostLength } from "@/lib/settings";

export const GET = api(
  "Get drafts error:",
  async (r, _, q) => {
    const { userId } = await me(r);
    need(parseStrictId(q.get("userId")) === userId, "Unauthorized", 403);
    return rows("SELECT * FROM drafts WHERE user_id = ? ORDER BY updated_at DESC", userId);
  },
  "Failed to get drafts",
);

export const POST = act(
  "Save draft error:",
  (u, { userId, content, imageUrl }) => {
    need(Number(userId) === u, "Unauthorized", 403);
    const text = str(content).trim(),
      max = getMaxPostLength(),
      limit = draftLimit(u),
      image =
        (imageUrl ?? "") === "" ? null : typeof imageUrl === "string" ? imageUrl.trim() : undefined;
    need(text, "content is required");
    need(text.length <= max, `本文は${max}文字以内で入力してください`);
    need(image !== undefined, "imageUrl は文字列で指定してください");
    need(image === null || image.length <= 2048, "画像URLが長すぎます");
    need(image === null || /^\/(api\/)?uploads\//.test(image), "画像URLが不正です");
    need(
      val("SELECT COUNT(*) FROM drafts WHERE user_id = ?", u) < limit,
      `下書きは${limit}件まで保存できます。不要な下書きを削除してください。`,
    );
    const id = val(
      "INSERT INTO drafts (user_id, content, image_url) VALUES (?, ?, ?) RETURNING id",
      u,
      text,
      image,
    );
    saveDb();
    return { id, message: "Draft saved" };
  },
  "Failed to save draft",
);

export const DELETE = act(
  "Delete draft error:",
  (u, { userId, draftId }) => {
    need(Number(userId) === u, "Unauthorized", 403);
    need(Number.isInteger(draftId) && draftId > 0, "draftId が不正です");
    const image = val("SELECT image_url FROM drafts WHERE id = ? AND user_id = ?", draftId, u);
    run("DELETE FROM drafts WHERE id = ? AND user_id = ?", draftId, u);
    saveDb();
    deleteUploadIfUnused(image);
    return { message: "Draft deleted" };
  },
  "Failed to delete draft",
);
