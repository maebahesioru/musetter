import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cookieのポリシー",
  description: "musetterのCookieのポリシー",
  alternates: { canonical: "/cookies" },
  openGraph: { title: "Cookieのポリシー | musetter", description: "musetterのCookieのポリシー", type: "website", url: "/cookies", siteName: "musetter", locale: "ja_JP" },
  twitter: { card: "summary", title: "Cookieのポリシー | musetter", description: "musetterのCookieのポリシー" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
