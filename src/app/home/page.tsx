import type { Metadata } from "next";
import HomeContent from "./HomeContent";

export const metadata: Metadata = {
  title: "ホーム",
  description: "フォロー中のヒカマニの投稿を時系列で表示します。",
};

export default function HomePage() {
  return <HomeContent />;
}
