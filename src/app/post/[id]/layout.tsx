import { Metadata } from "next";
import { getDb } from "@/lib/db";
import { getPostVisibilityForViewer, getViewerIdFromCookies } from "@/lib/privacy";

interface Props {
  params: Promise<{ id: string }>;
  children: React.ReactNode;
}

// 存在確認と 404 判定は page.tsx（サーバーコンポーネント）側で行う。
// ここは OGP/タイトルだけを担当し、見つからない場合は汎用タイトルを返す。
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const postId = Number(id);

  if (!Number.isInteger(postId) || postId <= 0) {
    return { title: "投稿が見つかりません" };
  }

  try {
    const viewerId = await getViewerIdFromCookies();
    const visibility = await getPostVisibilityForViewer(viewerId, postId);
    if (!visibility.exists) {
      return { title: "投稿が見つかりません" };
    }
    if (!visibility.visible) {
      // 非公開アカウント・ブロック関係・予約投稿は本文や画像をメタデータに出さない
      return { title: "投稿" };
    }

    const db = await getDb();
    const result = db.exec(
      `SELECT p.content, p.image_url, u.username, u.display_name
       FROM posts p
       JOIN users u ON p.user_id = u.id
       WHERE p.id = ?
         AND (p.is_published = 1 OR p.is_published IS NULL)`,
      [postId]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return { title: "投稿が見つかりません" };
    }

    const row = result[0].values[0];
    const content = typeof row[0] === "string" ? row[0] : "";
    const imageUrl = typeof row[1] === "string" ? row[1] : null;
    const displayName = typeof row[3] === "string" ? row[3] : "";

    const truncatedContent = content.length > 100 ? content.slice(0, 100) + "..." : content;
    const title = `${displayName}さんの投稿`;
    const images = imageUrl
      ? [{ url: imageUrl.split(",")[0], width: 1200, height: 630 }]
      : [{ url: "/logo.png", width: 512, height: 512 }];

    return {
      title,
      description: truncatedContent,
      alternates: { canonical: `/post/${postId}` },
      openGraph: { title, description: truncatedContent, type: "article", url: `/post/${postId}`, images, siteName: "Musetter", locale: "ja_JP" },
      twitter: { card: imageUrl ? "summary_large_image" : "summary", title, description: truncatedContent, images: images.map((i) => i.url) },
    };
  } catch (error) {
    console.error("post metadata failed:", error);
    return { title: "投稿" };
  }
}

export default function PostLayout({ children }: Props) {
  return <>{children}</>;
}
