import { ai, postInput, type In, type PostFields } from "@/lib/ai";

import { publish, quotable } from "./create";

export const POST = ai("post", 20, (u, b: In<PostFields | "quote_post_id">) => {
  const quote =
      typeof b.quote_post_id === "number" && b.quote_post_id > 0 ? b.quote_post_id : undefined,
    input = postInput(b, u, !!quote);
  quotable(u, quote);
  return publish(u, input, quote);
});
