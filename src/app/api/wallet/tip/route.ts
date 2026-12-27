import { fail, need, val, isId, type In } from "@/lib/open";
import { canInteractWithPost } from "@/lib/privacy";

import { send } from "../send";

export const POST = send(
  true,
  "Tip error:",
  "チップの送信回数が多すぎます。しばらく待ってから再試行してください。",
  "投稿IDと金額は必須です",
  "チップは整数で指定してください",
  "このユーザーにはチップを送れません",
  ({ postId }: In<"postId">, u) => {
    const post = Number(postId);
    need(isId(post), "投稿IDが不正です");
    return [
      () =>
        canInteractWithPost(u, post)
          ? val("SELECT user_id FROM posts WHERE id = ?", post)
          : fail("投稿が見つかりません", 404),
      post,
    ];
  },
);
