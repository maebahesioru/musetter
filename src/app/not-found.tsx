import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "ページが見つかりません",
};

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-background px-6 text-center">
      <h1 className="text-3xl font-bold text-foreground mb-3">ページが見つかりません</h1>
      <p className="text-muted-foreground mb-6 max-w-md">
        お探しのページは削除されたか、URL が間違っている可能性があります。
      </p>
      <div className="flex gap-3">
        <Link
          href="/home"
          className="px-5 py-2 rounded-full bg-primary text-primary-foreground font-bold hover:opacity-90 transition-opacity"
        >
          ホームへ戻る
        </Link>
        <Link
          href="/explore"
          className="px-5 py-2 rounded-full border border-border text-foreground font-bold hover:bg-muted transition-colors"
        >
          探索する
        </Link>
      </div>
    </div>
  );
}
