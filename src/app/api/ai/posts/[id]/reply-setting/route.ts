import {
  ai,
  need,
  ownPost,
  postOf,
  read,
  REPLY,
  run,
  saveDb,
  seePost,
  type In,
  oneOf,
} from "@/lib/ai";

export const PATCH = ai(
  "write",
  30,
  (u, b: In<"reply_setting">, post_id) => {
    const { reply_setting } = b;
    ownPost(post_id, u, "自分の投稿だけ変更できます");
    need(oneOf(reply_setting, ...REPLY), "reply_setting は everyone|following|mentioned|none です");
    run("UPDATE posts SET reply_setting = ? WHERE id = ?", reply_setting, post_id);
    saveDb();
    return { post_id, reply_setting };
  },
  "投稿",
);

export const GET = read(
  120,
  (u, _, post_id) => {
    seePost(post_id, u);
    return { post_id, reply_setting: postOf(post_id).reply_setting ?? "everyone" };
  },
  "投稿",
);
