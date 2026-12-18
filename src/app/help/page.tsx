"use client";

import { useState } from "react";
import { ArrowLeft, Search, ChevronRight, MessageCircle, Shield, User, Settings, Bell, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Sidebar } from "@/components/layout/Sidebar";

const categories = [
  {
    icon: User,
    title: "アカウント",
    items: [
      { q: "アカウントを作成するには？", a: "トップページの「アカウント作成」ボタンをクリックし、必要な情報を入力してください。" },
      { q: "パスワードを忘れた場合は？", a: "ログイン画面の「パスワードを忘れた場合」をクリックし、登録したメールアドレスを入力してください。" },
      { q: "アカウントを削除するには？", a: "設定 > アカウント > アカウント削除から削除できます。この操作は取り消せません。" },
    ],
  },
  {
    icon: Shield,
    title: "プライバシーと安全",
    items: [
      { q: "ユーザーをブロックするには？", a: "相手のプロフィールページで「...」メニューから「ブロック」を選択してください。" },
      { q: "ユーザーをミュートするには？", a: "相手のプロフィールページで「...」メニューから「ミュート」を選択してください。" },
      { q: "不適切なコンテンツを報告するには？", a: "投稿やユーザーの「...」メニューから「報告」を選択し、理由を選んでください。" },
    ],
  },
  {
    icon: MessageCircle,
    title: "投稿とメッセージ",
    items: [
      { q: "投稿を削除するには？", a: "自分の投稿の「...」メニューから「削除」を選択してください。" },
      { q: "ダイレクトメッセージを送るには？", a: "メッセージページで新規メッセージを作成し、送信先のユーザーを検索してください。" },
      { q: "投稿に画像を追加するには？", a: "投稿作成時に画像アイコンをクリックして、画像を選択してください。" },
    ],
  },
  {
    icon: Bell,
    title: "通知",
    items: [
      { q: "通知を管理するには？", a: "設定 > 通知から、受け取る通知の種類を選択できます。" },
      { q: "特定のユーザーからの通知をオフにするには？", a: "そのユーザーをミュートすると、通知も届かなくなります。" },
    ],
  },
  {
    icon: Settings,
    title: "設定",
    items: [
      { q: "表示テーマを変更するには？", a: "設定 > アクセシビリティ > 表示から、ライト/ダーク/ブラックモードを選択できます。" },
      { q: "プロフィールを編集するには？", a: "自分のプロフィールページで「プロフィールを編集」をクリックしてください。" },
    ],
  },
];

export default function HelpPage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [expandedItem, setExpandedItem] = useState<string | null>(null);

  const filteredCategories = searchQuery
    ? categories.map((cat) => ({
        ...cat,
        items: cat.items.filter(
          (item) =>
            item.q.toLowerCase().includes(searchQuery.toLowerCase()) ||
            item.a.toLowerCase().includes(searchQuery.toLowerCase())
        ),
      })).filter((cat) => cat.items.length > 0)
    : categories;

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
            <h1 className="text-xl font-bold">ヘルプセンター</h1>
          </div>

          <div className="px-4 pb-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="質問を検索"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-secondary rounded-full py-2.5 pl-10 pr-4 text-sm outline-none focus:bg-background focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
        </div>

        <nav className="grid grid-cols-2 gap-2 border-b border-border p-4 text-sm font-bold">
          <Link href="/rules.md" className="rounded-xl border border-border px-3 py-3 text-center hover:bg-secondary/50">ガイドライン</Link>
          <Link href="/coins" className="rounded-xl border border-border px-3 py-3 text-center hover:bg-secondary/50">ムセコインについて</Link>
          <Link href="/about" className="rounded-xl border border-border px-3 py-3 text-center hover:bg-secondary/50">運営者・連絡先</Link>
          <Link href="/contact" className="rounded-xl border border-border px-3 py-3 text-center hover:bg-secondary/50">お問い合わせ</Link>
        </nav>

        <div className="divide-y divide-border">
          {filteredCategories.map((category) => (
            <div key={category.title}>
              <button
                type="button"
                onClick={() => setExpandedCategory(expandedCategory === category.title ? null : category.title)}
                className="flex items-center gap-4 w-full px-4 py-4 hover:bg-secondary/50 transition-colors"
              >
                <category.icon className="h-6 w-6 text-primary" />
                <span className="flex-1 text-left font-medium">{category.title}</span>
                <ChevronRight className={`h-5 w-5 text-muted-foreground transition-transform ${expandedCategory === category.title ? "rotate-90" : ""}`} />
              </button>

              {expandedCategory === category.title && (
                <div className="bg-secondary/30">
                  {category.items.map((item, idx) => (
                    <div key={idx} className="border-t border-border">
                      <button
                        type="button"
                        onClick={() => setExpandedItem(expandedItem === `${category.title}-${idx}` ? null : `${category.title}-${idx}`)}
                        className="flex items-center gap-4 w-full px-4 py-3 hover:bg-secondary/50 transition-colors"
                      >
                        <span className="flex-1 text-left text-sm">{item.q}</span>
                        <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${expandedItem === `${category.title}-${idx}` ? "rotate-90" : ""}`} />
                      </button>
                      {expandedItem === `${category.title}-${idx}` && (
                        <div className="px-4 pb-3 text-sm text-muted-foreground">
                          {item.a}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="p-4 border-t border-border">
          <p className="text-sm text-muted-foreground text-center mb-4">
            お探しの回答が見つかりませんか？
          </p>
          <Link
            href="/contact"
            className="block w-full py-3 rounded-full bg-primary text-primary-foreground font-bold text-center hover:bg-primary/90"
          >
            お問い合わせ
          </Link>
          <p className="mt-4 text-center text-xs text-muted-foreground">
            運営: 十字架_mania（<Link href="/about" className="hover:underline">運営者・連絡先</Link>）
          </p>
        </div>
      </main>
    </div>
  );
}
