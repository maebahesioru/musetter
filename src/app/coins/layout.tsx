import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ムセコインについて",
  description: "musetterのサイト内ポイント「ムセコイン（MSC）」の説明。現金化・課金はなく、活動で貯めてショップや広告などで使えます。",
  alternates: { canonical: "/coins" },
  openGraph: { title: "ムセコインについて | musetter", description: "musetterのサイト内ポイント「ムセコイン（MSC）」の説明。現金化・課金はありません。", type: "website", url: "/coins", siteName: "musetter", locale: "ja_JP" },
  twitter: { card: "summary", title: "ムセコインについて | musetter", description: "musetterのサイト内ポイント「ムセコイン（MSC）」の説明。現金化・課金はありません。" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
