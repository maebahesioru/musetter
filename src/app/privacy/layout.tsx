import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "プライバシーポリシー",
  description: "musetterのプライバシーポリシー",
  alternates: { canonical: "/privacy" },
  openGraph: { title: "プライバシーポリシー | musetter", description: "musetterのプライバシーポリシー", type: "website", url: "/privacy", siteName: "musetter", locale: "ja_JP" },
  twitter: { card: "summary", title: "プライバシーポリシー | musetter", description: "musetterのプライバシーポリシー" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
