import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ヘルプセンター",
  description: "musetterの使い方・参加方法・よくある質問",
  alternates: { canonical: "/help" },
  openGraph: { title: "ヘルプセンター | musetter", description: "musetterの使い方・参加方法・よくある質問", type: "website", url: "/help", siteName: "musetter", locale: "ja_JP" },
  twitter: { card: "summary", title: "ヘルプセンター | musetter", description: "musetterの使い方・参加方法・よくある質問" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
