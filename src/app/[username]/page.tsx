import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getDb, one, type Cols } from "@/lib/db";
import { isReservedPath } from "@/lib/reservedRoutes";

import ProfileView from "./ProfileView";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ username: string }> };
type Profile = Cols<"users", "display_name" | "is_suspended" | "bio" | "avatar_url" | "is_private">;
const find = async ({ params }: Props) => {
  const { username } = await params;
  let user: Partial<Profile> | undefined;
  if (isReservedPath(username)) notFound();
  try {
    await getDb();
    user = one(
      "SELECT display_name, is_suspended, bio, avatar_url, is_private FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1",
      username,
    );
  } catch (error) {
    console.error("username existence check failed:", error);
    user = {};
  }
  return { ...(user ?? notFound()), username };
};

export const generateMetadata = async (props: Props): Promise<Metadata> => {
  const { username, display_name, is_suspended, bio, avatar_url, is_private } = await find(props),
    robots = { index: false, follow: false };
  if (is_suspended === 1) return { title: "Musetter", robots };
  const label = display_name || username,
    title = `${label} (@${username})`,
    description =
      (is_private !== 1 && bio?.replace(/\s+/g, " ").trim().slice(0, 160)) ||
      `@${username} のプロフィール（musetter）`,
    url = "/" + username,
    images = [
      avatar_url
        ? { url: avatar_url, alt: label }
        : { url: "/logo.png", width: 512, height: 512, alt: "musetter Logo" },
    ];
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: is_private === 1 ? robots : null,
    openGraph: {
      title,
      description,
      type: "profile",
      url,
      siteName: "musetter",
      locale: "ja_JP",
      images,
    },
    twitter: { card: "summary", title, description, images: images.map((i) => i.url) },
  };
};

const Page = async (props: Props) => <ProfileView username={(await find(props)).username} />;
export default Page;
