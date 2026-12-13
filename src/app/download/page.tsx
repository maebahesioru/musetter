"use client";

import { ArrowLeft, Smartphone, Download, Shield, Zap, Bell } from "lucide-react";
import { useRouter } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";

const features = [
  {
    icon: Zap,
    title: "高速で軽量",
    description: "ネイティブアプリならではのスムーズな操作感",
  },
  {
    icon: Bell,
    title: "プッシュ通知",
    description: "新しい通知をリアルタイムで受け取れます",
  },
  {
    icon: Shield,
    title: "安全・安心",
    description: "公式サイトから直接ダウンロード",
  },
];

export default function DownloadPage() {
  const router = useRouter();

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />

      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px]">
        <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border">
          <div className="flex items-center gap-4 px-4 py-3">
            <button
              type="button"
              onClick={() => router.back()}
              className="rounded-full p-2 hover:bg-secondary transition-colors"
              aria-label="戻る"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <h1 className="text-xl font-bold">アプリをダウンロード</h1>
          </div>
        </div>

        <div className="p-6">
          {/* Hero */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-primary/10 mb-4">
              <Smartphone className="w-10 h-10 text-primary" />
            </div>
            <h2 className="text-2xl font-bold mb-2">Musetter for Android</h2>
            <p className="text-muted-foreground">
              スマホでいつでもMusetterを楽しもう
            </p>
          </div>

          {/* Download Button */}
          <a
            href="/downloads/musetter.apk"
            download
            className="flex items-center justify-center gap-3 w-full py-4 rounded-full bg-primary text-primary-foreground font-bold text-lg hover:bg-primary/90 transition-colors mb-8"
          >
            <Download className="w-6 h-6" />
            APKをダウンロード
          </a>

          {/* Features */}
          <div className="space-y-4 mb-8">
            {features.map((feature) => (
              <div
                key={feature.title}
                className="flex items-start gap-4 p-4 rounded-xl bg-secondary/50"
              >
                <div className="p-2 rounded-lg bg-primary/10">
                  <feature.icon className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h3 className="font-semibold">{feature.title}</h3>
                  <p className="text-sm text-muted-foreground">
                    {feature.description}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Install Instructions */}
          <div className="border border-border rounded-xl p-4">
            <h3 className="font-bold mb-3">インストール方法</h3>
            <ol className="space-y-2 text-sm text-muted-foreground">
              <li className="flex gap-2">
                <span className="font-bold text-foreground">1.</span>
                上のボタンからAPKをダウンロード
              </li>
              <li className="flex gap-2">
                <span className="font-bold text-foreground">2.</span>
                ダウンロードしたファイルを開く
              </li>
              <li className="flex gap-2">
                <span className="font-bold text-foreground">3.</span>
                「提供元不明のアプリ」を許可（初回のみ）
              </li>
              <li className="flex gap-2">
                <span className="font-bold text-foreground">4.</span>
                インストールをタップして完了！
              </li>
            </ol>
          </div>

          {/* Version Info */}
          <div className="mt-6 text-center text-sm text-muted-foreground">
            <p>バージョン 1.0.0 • Android 7.0以上</p>
          </div>
        </div>
      </main>

      <RightSidebar />
    </div>
  );
}
