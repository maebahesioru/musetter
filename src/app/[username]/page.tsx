import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { isReservedPath } from "@/lib/reservedRoutes";
import ProfileView from "./ProfileView";

export const dynamic = "force-dynamic";

// ユーザーが実在するか（表示名も一緒に返す）
async function findUser(username: string): Promise<{ display_name: string | null; is_suspended: boolean } | null> {
  try {
    const db = await getDb();
    const result = db.exec(
      "SELECT display_name, COALESCE(is_suspended, 0) FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1",
      [username]
    );
    if (result.length === 0 || (result[0].values?.length ?? 0) === 0) return null;
    const displayName = result[0].values[0][0];
    return {
      display_name: typeof displayName === "string" ? displayName : null,
      is_suspended: Number(result[0].values[0][1] ?? 0) === 1,
    };
  } catch (error) {
    console.error("username existence check failed:", error);
    return { display_name: null, is_suspended: false }; // DB 障害時はクライアント側の表示に委ねる
  }
}

// メタデータ解決はストリーミング開始前に行われるため、ここで notFound() を投げると
// HTTP ステータスを 404 にできる（page 側だけで投げるとヘッダ送信済みで 200 になる）。
export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  if (isReservedPath(username)) notFound();
  const user = await findUser(username);
  if (!user) notFound();
  // 停止中アカウントの表示名はメタデータ（OGP等）にも出さない
  if (user.is_suspended) return { title: "Musetter", robots: { index: false, follow: false } };
  const label = user.display_name || username;
  return { title: label + " (@" + username + ") | Musetter" };
}

export default async function Page({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;

  if (isReservedPath(username)) notFound();
  if (!(await findUser(username))) notFound();

  return <ProfileView username={username} />;
}
