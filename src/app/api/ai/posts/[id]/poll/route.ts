import { ai, fail, need, num, postOf, read, seePost, type In, isId } from "@/lib/ai";
import { getPollByPostId, vote } from "@/lib/models/poll";

import { check } from "../reactions";

const NONE = "この投稿に投票はありません";

export const GET = read(
  120,
  (u, _, id) => {
    seePost(id, u);
    return { poll: getPollByPostId(id, u) ?? fail(NONE, 404) };
  },
  "投稿",
);

export const POST = ai(
  "engagement",
  60,
  (u, b: In<"option_id" | "optionId">, id) => {
    postOf(id);
    check(u, id, true, "この投票には参加できません");
    const option = num(b.option_id) ?? num(b.optionId);
    need(isId(option), "option_id が不正です");
    return {
      voted: true,
      poll: vote(u, id, option, [
        NONE,
        "投票は終了しています",
        "選択肢が不正です",
        "既に投票済みです",
      ]),
    };
  },
  "投稿",
);
