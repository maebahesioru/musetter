import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import Content from "./CommentContent";

// クライアントコンポーネントの page は HTML シェルを先に流してしまい 200 のソフト404 になるため、
// サーバー側で存在確認してから notFound() を投げる。
export const dynamic = "force-dynamic";

function parseId(raw: string): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0 || raw.trim() !== String(n)) return null;
  return n;
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const numericId = parseId(id);
  if (numericId === null) notFound();

  let exists = true; // DB 障害時はクライアント側の表示に委ねる
  try {
    const db = await getDb();
    const result = db.exec("SELECT 1 FROM comments WHERE id = ? LIMIT 1", [numericId]);
    exists = result.length > 0 && (result[0].values?.length ?? 0) > 0;
  } catch (error) {
    console.error("コメント existence check failed:", error);
  }
  if (!exists) notFound();

  return <Content id={String(numericId)} />;
}
