import type { Metadata } from "next";

import { metadataOf } from "@/app/contentPages";
import { one } from "@/lib/db";
import { canInteractWithPost, getViewerIdFromCookies } from "@/lib/privacy";

export const generateMetadata = metadataOf(
  "投稿",
  "post",
  async (id): Promise<Metadata | undefined> => {
    const v = await getViewerIdFromCookies(),
      p = one(
        "SELECT p.content, p.image_url, p.is_published, u.id author, u.display_name FROM posts p LEFT JOIN users u ON p.user_id = u.id WHERE p.id = ?",
        id,
      );
    if (p && !canInteractWithPost(v, id)) return { title: "投稿" };
    if (!p?.author || p.is_published === 0) return undefined;
    const { content, image_url: image } = p,
      title = `${p.display_name ?? ""}さんの投稿`,
      description = content.length > 100 ? content.slice(0, 100) + "..." : content,
      url = "/post/" + id,
      images = [
        image
          ? { url: image.split(",")[0] ?? "", width: 1200, height: 630 }
          : { url: "/logo.png", width: 512, height: 512 },
      ];
    return {
      title,
      description,
      alternates: { canonical: url },
      openGraph: {
        title,
        description,
        type: "article",
        url,
        images,
        siteName: "Musetter",
        locale: "ja_JP",
      },
      twitter: {
        card: image ? "summary_large_image" : "summary",
        title,
        description,
        images: images.map((i) => i.url),
      },
    };
  },
);

export { default } from "@/components/layout/ContentLayout";
