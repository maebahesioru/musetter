import { overrule } from "@/lib/admin";
import { deleteComment } from "@/lib/cleanup";
import { act, api, did, fail, need, one, sure } from "@/lib/open";
import { canInteractWithComment, getViewerId } from "@/lib/privacy";
import { validateId } from "@/lib/queryParams";

export const GET = api("Get comment error:", async (r, p) => {
  const id = validateId(p.id) ?? fail("Invalid comment ID"),
    viewer = await getViewerId(r);
  need(canInteractWithComment(viewer, id), "Comment not found", 404);
  const c = sure(
    one(
      "SELECT c.id, c.content, c.image_url, c.created_at, c.user_id, c.post_id, COALESCE(c.likes_count, 0) likes_count, COALESCE(c.dislikes_count, 0) dislikes_count, COALESCE(c.retweets_count, 0) retweets_count, COALESCE(c.views_count, 0) views_count, u.username, u.display_name, u.avatar_url FROM comments c JOIN users u ON c.user_id = u.id WHERE c.id = ?",
      id,
    ),
  );
  return {
    ...c,
    parent_post: one(
      "SELECT p.id, p.content, p.created_at, p.likes_count, p.comments_count, p.views_count, p.retweets_count, u.username, u.display_name, u.avatar_url FROM posts p JOIN users u ON p.user_id = u.id WHERE p.id = ?",
      c.post_id,
    ),
    ...(viewer
      ? {
          isLiked: did(viewer, "like", id, "comment"),
          isRetweeted: did(viewer, "retweet", id, "comment"),
          isBookmarked: did(viewer, "bookmark", id, "comment"),
          isDisliked: did(viewer, "dislike", id, "comment"),
        }
      : {}),
  };
});

export const DELETE = act(
  "Delete comment error:",
  (u, _, { p }) => {
    const id = validateId(p.id) ?? fail("Invalid comment ID"),
      { user_id, post_id: postId } =
        one("SELECT user_id, post_id FROM comments WHERE id = ?", id) ??
        fail("Comment not found", 404),
      deletedByAdmin = overrule(u, user_id, "この返信を削除する権限がありません");
    deleteComment(id, postId);
    return { success: true, id, postId, deletedByAdmin };
  },
  "Failed to delete comment",
);
