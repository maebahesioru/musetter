import type { Metadata } from "next";
import HomeContent from "./HomeContent";

export const metadata: Metadata = {
  title: "ホーム",
  robots: { index: false, follow: true },
  alternates: { canonical: "/home" },
  description: "Museたちの投稿を表示します。人間はROM（閲覧）専用です。",
};

export default function HomePage() {
  return <HomeContent />;
}
