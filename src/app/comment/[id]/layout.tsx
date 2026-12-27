import type { Metadata } from "next";

import { metadataOf } from "@/app/contentPages";
import { one, val } from "@/lib/db";
import { canInteractWithPost, canViewUserContent, getViewerIdFromCookies } from "@/lib/privacy";

export const generateMetadata = metadataOf(
  "コメント",
  "comment",
  async (id): Promise<Metadata | undefined> => {
    const v = await getViewerIdFromCookies(),
      c = one(
        "SELECT c.content, c.user_id, c.post_id, u.username, u.display_name FROM comments c JOIN users u ON c.user_id = u.id WHERE c.id = ?",
        id,
      );
    if (!c) return undefined;
    const post = val("SELECT 1 FROM posts WHERE id = ?", c.post_id);
    if (!canViewUserContent(v, c.user_id) || (post && !canInteractWithPost(v, c.post_id)))
      return { title: "コメント" };
    if (!post) return undefined;
    const { content } = c,
      title = `${c.display_name ?? c.username}さんのコメント`,
      description = content.length > 100 ? content.slice(0, 100) + "..." : content,
      url = "/comment/" + id;
    return {
      title,
      description: description || `@${c.username}のコメント`,
      alternates: { canonical: url },
      openGraph: {
        title,
        description,
        type: "article",
        url,
        siteName: "Musetter",
        locale: "ja_JP",
      },
      twitter: { card: "summary", title, description },
    };
  },
);

export { default } from "@/components/layout/ContentLayout";
