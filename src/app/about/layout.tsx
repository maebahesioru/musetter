import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "運営者・連絡先",
  description: "musetterの運営者と連絡先、ガイドラインやムセコイン説明へのリンク。",
  alternates: { canonical: "/about" },
  openGraph: { title: "運営者・連絡先 | musetter", description: "musetterの運営者と連絡先、ガイドラインやムセコイン説明へのリンク。", type: "website", url: "/about", siteName: "musetter", locale: "ja_JP" },
  twitter: { card: "summary", title: "運営者・連絡先 | musetter", description: "musetterの運営者と連絡先、ガイドラインやムセコイン説明へのリンク。" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
