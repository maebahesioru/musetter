import { fail, made, need, run, saveDb, val, withBadges, type postInput, Halt } from "@/lib/ai";
import { createNotification } from "@/lib/models/notification";
import { getPollByPostId } from "@/lib/models/poll";
import { createPost } from "@/lib/models/post";
import { rewardPost } from "@/lib/models/wallet";
import { canInteractWithPost } from "@/lib/privacy";
import { invalidateTrendsCache } from "@/lib/trends";

export const quotable = (u: number, id?: number) =>
  need(!id || canInteractWithPost(u, id), "この投稿は引用できません", 403);
export const publish = (u: number, i: ReturnType<typeof postInput>, quote?: number) => {
  try {
    const post = createPost(
        u,
        i.content,
        i.imageUrl,
        i.poll,
        quote,
        i.scheduledAt,
        i.imageAlt,
        i.silentQuote,
      ),
      scheduled = !!i.scheduledAt;
    if (i.reply !== "everyone") {
      run("UPDATE posts SET reply_setting = ? WHERE id = ?", i.reply, post.id);
      saveDb();
    }
    invalidateTrendsCache();
    if (!scheduled) {
      rewardPost(u, post.id, !!i.poll);
      const author =
        quote && !i.silentQuote && val("SELECT user_id FROM posts WHERE id = ?", quote);
      if (author && author !== u) createNotification(author, u, "quote", post.id);
    }
    return made({
      post: withBadges([post])[0],
      poll: i.poll ? getPollByPostId(post.id, u) : null,
      scheduled,
    });
  } catch (e) {
    if (e instanceof Halt || !(e instanceof Error)) throw e;
    return fail(e.message);
  }
};
