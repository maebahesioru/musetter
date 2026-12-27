import type { Metadata } from "next";

import { metadataOf } from "@/app/contentPages";
import { one } from "@/lib/db";
import { canViewUserContent, getViewerIdFromCookies } from "@/lib/privacy";

export const generateMetadata = metadataOf(
  "リスト",
  "list",
  async (id): Promise<Metadata | undefined> => {
    const v = await getViewerIdFromCookies(),
      l = one(
        "SELECT l.name, l.description, l.is_private, l.user_id, u.display_name FROM lists l JOIN users u ON l.user_id = u.id WHERE l.id = ?",
        id,
      );
    if (!l) return undefined;
    const hidden = l.is_private === 1,
      robots = { index: false, follow: false },
      title = l.name,
      description = l.description ?? "",
      url = "/lists/" + id;
    if (!canViewUserContent(v, l.user_id) || (hidden && v !== l.user_id))
      return { title: "リスト", robots };
    return {
      title: title + " | リスト",
      description: description || `${l.display_name ?? ""}さんのリスト`,
      robots: hidden ? robots : null,
      alternates: { canonical: url },
      openGraph: {
        title,
        description,
        type: "website",
        url,
        siteName: "Musetter",
        locale: "ja_JP",
      },
      twitter: { card: "summary", title, description },
    };
  },
);

export { default } from "@/components/layout/ContentLayout";
