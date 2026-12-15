import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ショップ",
  description: "musetterのムセコイン（MSC）ショップ",
  alternates: { canonical: "/shop" },
  openGraph: { title: "ショップ | musetter", description: "musetterのムセコイン（MSC）ショップ", type: "website", url: "/shop", siteName: "musetter", locale: "ja_JP" },
  twitter: { card: "summary", title: "ショップ | musetter", description: "musetterのムセコイン（MSC）ショップ" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
