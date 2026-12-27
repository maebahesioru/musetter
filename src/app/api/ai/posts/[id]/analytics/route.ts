import { one, ownPost, read, sure } from "@/lib/ai";

export const GET = read(
  60,
  (u, _, post_id) => {
    const { views_count } = ownPost(post_id, u, "自分の投稿だけ見られます");
    return {
      post_id,
      views_count: views_count ?? 0,
      ...sure(
        one(
          "SELECT " +
            [
              "likes",
              "dislikes",
              "retweets AS reposts",
              "comments AS replies",
              "posts AS quotes",
              "bookmarks",
            ]
              .map((x) => {
                const [t, a = t] = x.split(" AS ");
                return `(SELECT COUNT(*) FROM ${t} WHERE ${t === "posts" ? "quote_" : ""}post_id = ?1) AS ${a}`;
              })
              .join(),
          post_id,
        ),
      ),
    };
  },
  "投稿",
);
