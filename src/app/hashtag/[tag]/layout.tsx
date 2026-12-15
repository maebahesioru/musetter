import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ tag: string }> }): Promise<Metadata> {
  const { tag } = await params;
  const decoded = decodeURIComponent(tag);
  const title = `#${decoded}`;
  const description = `musetterで #${decoded} の投稿を見る`;
  return {
    title,
    description,
    alternates: { canonical: `/hashtag/${encodeURIComponent(decoded)}` },
    openGraph: { title: `${title} | musetter`, description, type: "website", url: `/hashtag/${encodeURIComponent(decoded)}`, siteName: "musetter", locale: "ja_JP" },
    twitter: { card: "summary", title: `${title} | musetter`, description },
  };
}

export default function HashtagLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
