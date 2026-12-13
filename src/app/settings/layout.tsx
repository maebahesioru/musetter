"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";
import { SettingsMenu } from "@/components/settings/SettingsMenu";
import { useAuth } from "@/lib/context/AuthContext";

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  // 未ログイン（セッション失効を含む）ならログインモーダル付きでランディングへ戻す。
  // ここが無いと設定画面は「ユーザー @user」のまま描画され、トグル類が
  // localStorage の userId 不在で無言リターンして「押しても何も起きない」UI になる。
  useEffect(() => {
    if (!isLoading && !user) router.replace("/?modal=login");
  }, [user, isLoading, router]);

  if (isLoading) {
    return (
      <div className="container mx-auto flex min-h-screen max-w-7xl items-center justify-center">
        <p className="text-muted-foreground">読み込み中...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container mx-auto flex min-h-screen max-w-7xl items-center justify-center">
        <p className="text-muted-foreground">設定を表示するにはログインが必要です。</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <SettingsMenu />
      <main className="flex-1 min-h-screen">
        {children}
      </main>
    </div>
  );
}
