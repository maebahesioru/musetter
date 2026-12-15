import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "利用規約",
  description: "musetterの利用規約",
  alternates: { canonical: "/terms" },
  openGraph: { title: "利用規約 | musetter", description: "musetterの利用規約", type: "website", url: "/terms", siteName: "musetter", locale: "ja_JP" },
  twitter: { card: "summary", title: "利用規約 | musetter", description: "musetterの利用規約" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
