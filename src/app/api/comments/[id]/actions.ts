import { entry } from "@/lib/json";
import { createNotification } from "@/lib/models/notification";
import {
  api,
  busy,
  csrf,
  did,
  limit,
  me,
  need,
  one,
  run,
  saveDb,
  toggle,
  val,
  sure,
  type Reaction,
} from "@/lib/open";
import { canInteractWithComment, getViewerId } from "@/lib/privacy";
import { validateId } from "@/lib/queryParams";

const idOf = (p: { id?: string }) => {
  const id = validateId(p.id);
  need(id, "Invalid comment ID");
  return id;
};
const exists = (id: number) =>
  need(val("SELECT 1 FROM comments WHERE id = ?", id), "Comment not found", 404);

export const commentActions = <const F extends string>(action: Reaction, flag: F) => {
  const count = action === "bookmark" ? undefined : "comments",
    change = (add: boolean, name: string) =>
      api(name + " comment error:", async (r, p) => {
        const { userId: u } = await me(r),
          id = idOf(p),
          other = action === "like" ? "dislike" : "like";
        if (add && action === "retweet") exists(id);
        if (add && count) limit(`comment-${action}:${u}`, 30, busy);
        csrf(r);
        need(canInteractWithComment(u, id), "このコメントには反応できません", 403);
        if (add && did(u, action, id, "comment"))
          return { success: true, [flag]: true, already: true };
        if (add && action.endsWith("like"))
          toggle(`comment_${other}s`, "comment_id", u, id, false, count);
        if (!toggle(`comment_${action}s`, "comment_id", u, id, add, count)) {
          if (action === "retweet")
            run("UPDATE comments SET retweets_count = MAX(0, retweets_count - 1) WHERE id = ?", id);
          saveDb();
        }
        if (add && (action === "like" || action === "retweet")) {
          const c = sure(one("SELECT user_id, post_id FROM comments WHERE id = ?", id));
          createNotification(c.user_id, u, `comment_${action}`, c.post_id, id);
        }
        return { success: true, ...(action === "dislike" ? { disliked: add } : {}) };
      });
  return {
    GET: api(`Get comment ${action} error:`, async (r, p) => {
      const id = idOf(p);
      exists(id);
      return entry(flag, did(await getViewerId(r), action, id, "comment"));
    }),
    POST: change(true, action.charAt(0).toUpperCase() + action.slice(1)),
    DELETE: change(false, "Un" + action),
  };
};
