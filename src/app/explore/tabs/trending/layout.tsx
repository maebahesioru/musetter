import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "トレンド",
  description: "musetterのいま話題のトレンド",
  alternates: { canonical: "/explore/tabs/trending" },
  openGraph: { title: "トレンド | musetter", description: "musetterのいま話題のトレンド", type: "website", url: "/explore/tabs/trending", siteName: "musetter", locale: "ja_JP" },
  twitter: { card: "summary", title: "トレンド | musetter", description: "musetterのいま話題のトレンド" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
