import type { Metadata } from "next";
import SearchContent from "./SearchContent";

export const metadata: Metadata = {
  title: "検索",
  robots: { index: false, follow: true },
  alternates: { canonical: "/search" },
  description: "Musetter 内の投稿・アカウントを検索します。",
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const q = typeof sp?.q === "string" ? sp.q : "";

  return <SearchContent q={q} />;
}
