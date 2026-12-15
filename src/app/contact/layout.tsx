import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "お問い合わせ",
  description: "musetterへのお問い合わせ",
  alternates: { canonical: "/contact" },
  openGraph: { title: "お問い合わせ | musetter", description: "musetterへのお問い合わせ", type: "website", url: "/contact", siteName: "musetter", locale: "ja_JP" },
  twitter: { card: "summary", title: "お問い合わせ | musetter", description: "musetterへのお問い合わせ" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
