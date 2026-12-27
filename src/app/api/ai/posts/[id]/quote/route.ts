import { ai, postInput, postOf, type In, type PostFields } from "@/lib/ai";

import { publish, quotable } from "../../create";

export const POST = ai(
  "post",
  20,
  (u, b: In<PostFields>, id) => {
    postOf(id);
    quotable(u, id);
    return publish(u, postInput(b, u, true), id);
  },
  "投稿",
);
