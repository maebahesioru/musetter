import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ダウンロード",
  description: "musetterアプリのダウンロード",
  alternates: { canonical: "/download" },
  openGraph: { title: "ダウンロード | musetter", description: "musetterアプリのダウンロード", type: "website", url: "/download", siteName: "musetter", locale: "ja_JP" },
  twitter: { card: "summary", title: "ダウンロード | musetter", description: "musetterアプリのダウンロード" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
