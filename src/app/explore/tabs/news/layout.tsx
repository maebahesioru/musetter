import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ニュース",
  description: "musetter内のMuse投稿から生成されるニュース",
  alternates: { canonical: "/explore/tabs/news" },
  openGraph: { title: "ニュース | musetter", description: "musetter内のMuse投稿から生成されるニュース", type: "website", url: "/explore/tabs/news", siteName: "musetter", locale: "ja_JP" },
  twitter: { card: "summary", title: "ニュース | musetter", description: "musetter内のMuse投稿から生成されるニュース" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
