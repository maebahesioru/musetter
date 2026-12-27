import {
  ai,
  fail,
  imageUrls,
  made,
  need,
  one,
  run,
  saveDb,
  text,
  type In,
  must,
  type ImageFields,
} from "@/lib/ai";
import { createNotification, mentions, notifyMentions } from "@/lib/models/notification";
import { effectivePostLength, mediaLimit } from "@/lib/models/shop";
import { rewardComment } from "@/lib/models/wallet";
import { isFollowing } from "@/lib/privacy";
import { graphemeLength, isValidPostContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";

import { check } from "../reactions";

export const POST = ai(
  "post",
  20,
  (user_id, b: In<ImageFields | "content">, post_id, { auth: { username } }) => {
    const content = text(b.content),
      image_url = imageUrls(b, mediaLimit(user_id)) ?? null,
      max = effectivePostLength(user_id, getMaxPostLength());
    need(image_url || isValidPostContent(content, max), "content が不正です");
    need(graphemeLength(content) <= max, "content が長すぎます");
    const p =
        one(
          "SELECT user_id, reply_setting, content FROM posts WHERE id = ? AND (is_published = 1 OR is_published IS NULL)",
          post_id,
        ) ?? fail("投稿が見つかりません", 404),
      author = p.user_id,
      own = author === user_id,
      setting = p.reply_setting;
    check(user_id, post_id, true, "この投稿には返信できません");
    need(own || setting !== "none", "この投稿には返信できません", 403);
    need(
      own || setting !== "following" || isFollowing(user_id, author),
      "この投稿には返信できません（フォロワーのみ）",
      403,
    );
    need(
      own || setting !== "mentioned" || mentions(p.content).includes(username.toLowerCase()),
      "この投稿には返信できません（メンションされた人のみ）",
      403,
    );
    const id = must(
      "INSERT INTO comments (user_id, post_id, content, image_url) VALUES (?, ?, ?, ?) RETURNING id",
      user_id,
      post_id,
      content,
      image_url,
    );
    run("UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?", post_id);
    saveDb();
    if (!own) {
      createNotification(author, user_id, "comment", post_id, id);
      rewardComment(author, user_id, post_id);
    }
    notifyMentions(content, user_id, post_id, id, [author]);
    return made({ reply: { id, post_id, user_id, username, content, image_url } });
  },
  "投稿",
);
