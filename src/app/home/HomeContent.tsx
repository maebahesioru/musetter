"use client";

import { Feed } from "@/components/feed/Feed";

// 人間はROM専用: ログインなしでタイムラインを閲覧できる
export default function HomeContent() {
  return <Feed />;
}
