import { Metadata } from "next";
import { getDb } from "@/lib/db";
import { getPostVisibilityForViewer, getViewerIdFromCookies, canViewUserContent } from "@/lib/privacy";

interface Props {
  params: Promise<{ id: string }>;
  children: React.ReactNode;
}

// 存在確認と 404 判定は page.tsx（サーバーコンポーネント）側で行う。
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const commentId = Number(id);
  if (!Number.isInteger(commentId) || commentId <= 0) return { title: "コメントが見つかりません" };

  try {
    const viewerId = await getViewerIdFromCookies();
    const db = await getDb();
    const result = db.exec(
      `SELECT c.content, c.user_id, c.post_id, u.username, u.display_name
       FROM comments c
       JOIN users u ON c.user_id = u.id
       WHERE c.id = ?`,
      [commentId]
    );
    if (result.length === 0 || result[0].values.length === 0) return { title: "コメントが見つかりません" };

    const row = result[0].values[0];
    const content = typeof row[0] === "string" ? row[0] : "";
    const commentAuthorId = Number(row[1]);
    const postId = Number(row[2]);
    const username = typeof row[3] === "string" ? row[3] : "";
    const displayName = typeof row[4] === "string" ? row[4] : username;

    // コメント著者のコンテンツが見えない閲覧者（ブロック/停止/鍵アカ非フォロワー）には汎用タイトルのみ
    if (!(await canViewUserContent(viewerId, commentAuthorId))) {
      return { title: "コメント" };
    }
    const parentVisibility = await getPostVisibilityForViewer(viewerId, postId);
    if (!parentVisibility.exists) return { title: "コメントが見つかりません" };
    if (!parentVisibility.visible) {
      // 親投稿が見えない場合はコメント本文をメタデータに出さない
      return { title: "コメント" };
    }

    const description = content.length > 100 ? content.slice(0, 100) + "..." : content;

    return {
      title: `${displayName}さんのコメント`,
      description: description || `@${username}のコメント`,
      alternates: { canonical: `/comment/${commentId}` },
      openGraph: { title: `${displayName}さんのコメント`, description, type: "article", url: `/comment/${commentId}`, siteName: "Musetter", locale: "ja_JP" },
      twitter: { card: "summary", title: `${displayName}さんのコメント`, description },
    };
  } catch (error) {
    console.error("comment metadata failed:", error);
    return { title: "コメント" };
  }
}

export default function CommentLayout({ children }: Props) {
  return <>{children}</>;
}
