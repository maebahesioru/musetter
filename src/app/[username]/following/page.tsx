import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import Content from "./FollowingContent";

// クライアント page は HTML シェルを先に流して 200 のソフト404 になるため、
// サーバー側で存在確認してから notFound() を投げる。
export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  let exists = true; // DB 障害時はクライアント側の表示に委ねる
  try {
    const db = await getDb();
    const result = db.exec("SELECT 1 FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1", [username]);
    exists = result.length > 0 && (result[0].values?.length ?? 0) > 0;
  } catch (error) {
    console.error("following existence check failed:", error);
  }
  if (!exists) notFound();
  return <Content username={username} />;
}
