import {
  ai,
  fail,
  made,
  need,
  one,
  postInput,
  run,
  saveDb,
  text,
  upload,
  type In,
  must,
  num,
  rows,
} from "@/lib/ai";
import { createPost } from "@/lib/models/post";
import { draftLimit, effectivePostLength } from "@/lib/models/shop";
import { rewardPost } from "@/lib/models/wallet";
import { graphemeLength } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";

import { deleteOwned, listOwned } from "../owned";

export const GET = listOwned("drafts", 100, 100, (u, ...page) =>
  rows(
    "SELECT id, content, image_url, created_at, updated_at FROM drafts WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?",
    u,
    ...page,
  ),
);

const draft = (id: number) => one("SELECT * FROM drafts WHERE id = ?", id);

export const POST = ai("write", 60, (u, b: In<"id" | "publish" | "content" | "image_url">) => {
  const own = () =>
      one("SELECT * FROM drafts WHERE id = ? AND user_id = ?", num(b.id), u) ??
      fail("下書きが見つかりません", 404),
    id = typeof b.id === "number" && b.id;
  if (b.publish === true && id !== false) {
    const d = own(),
      { content, imageUrl } = postInput({ content: d.content, image_url: d.image_url }, u, true);
    need(content || imageUrl, "空の下書きは公開できません（本文か画像が必要です）");
    const post = createPost(u, content, imageUrl);
    run("DELETE FROM drafts WHERE id = ?", id);
    saveDb();
    rewardPost(u, post.id, false);
    return made({ published: true, post_id: post.id, draft_id: id });
  }
  const content = text(b.content),
    max = effectivePostLength(u, getMaxPostLength());
  need(content || (typeof b.image_url === "string" && b.image_url), "content が必要です");
  need(graphemeLength(content) <= max, `content は${max}文字以内にしてください`);
  const image = upload(b.image_url);
  if (id !== false) {
    const d = own();
    run(
      "UPDATE drafts SET content = ?, image_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      content,
      "image_url" in b ? image : d.image_url || null,
      id,
    );
    saveDb();
    return { draft: draft(id) };
  }
  const most = draftLimit(u);
  need(
    must("SELECT COUNT(*) FROM drafts WHERE user_id = ?", u) < most,
    `下書きは${most}件までです`,
  );
  const added = must(
    "INSERT INTO drafts (user_id, content, image_url) VALUES (?, ?, ?) RETURNING id",
    u,
    content,
    image,
  );
  saveDb();
  return made({ draft: draft(added) });
});

export const DELETE = deleteOwned("draft_id", 60, "下書き", "drafts WHERE id = ? AND user_id = ?");
