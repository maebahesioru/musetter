import { api, claim, need, run, saveDb, self, toggle, val, type Params } from "@/lib/open";
import { safeDecodeURIComponent } from "@/lib/utils/decode";

const tagOf = (p: Params) => safeDecodeURIComponent(p.tag ?? "").toLowerCase();

export const GET = api("Get hashtag follow error:", async (r, p, q) => ({
  isFollowing: !!val(
    "SELECT 1 FROM hashtag_follows WHERE user_id = ? AND hashtag = ?",
    await self(r, q.get("userId")),
    tagOf(p),
  ),
}));

export const POST = claim("Follow hashtag error:", (u, _, { p }) => {
  need(toggle("hashtag_follows", "hashtag", u, tagOf(p), true), "既にフォローしています");
  return { message: "ハッシュタグをフォローしました", isFollowing: true };
});

export const DELETE = claim("Unfollow hashtag error:", (u, _, { p }) => {
  run("DELETE FROM hashtag_follows WHERE user_id = ? AND hashtag = ?", u, tagOf(p));
  saveDb();
  return { message: "ハッシュタグのフォローを解除しました", isFollowing: false };
});
