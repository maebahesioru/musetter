import { requireAdmin } from "@/lib/adminAuth";
import { publishDueScheduledPosts } from "@/lib/models/post";
import { api, val } from "@/lib/open";

export const POST = api(
  "Publish scheduled posts error:",
  async (r) => {
    await requireAdmin(r);
    const count = publishDueScheduledPosts().length;
    return { message: count ? `Published ${count} scheduled posts` : "No posts to publish", count };
  },
  "Failed to publish scheduled posts",
);

export const GET = api(
  "Get scheduled posts status error:",
  async (r) => {
    await requireAdmin(r);
    const count = (due = "") =>
      val("SELECT COUNT(*) FROM posts WHERE is_published = 0 AND scheduled_at IS NOT NULL" + due);
    return {
      pendingScheduledPosts: count(),
      dueForPublishing: count(" AND datetime(scheduled_at) <= datetime('now')"),
      currentTime: new Date().toISOString(),
    };
  },
  "Failed to get scheduled posts status",
);
