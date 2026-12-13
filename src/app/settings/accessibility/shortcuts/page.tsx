"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";

const shortcuts = [
  {
    category: "アクション",
    items: [
      { keys: ["n"], description: "新しいポストを作成" },
      { keys: ["/"], description: "検索" },
      { keys: ["?"], description: "ショートカットヘルプを表示" },
      { keys: ["Escape"], description: "モーダルを閉じる" },
    ],
  },
  {
    category: "ナビゲーション",
    items: [
      { keys: ["g", "h"], description: "ホームに移動" },
      { keys: ["g", "e"], description: "話題を検索に移動" },
      { keys: ["g", "n"], description: "通知に移動" },
      { keys: ["g", "m"], description: "メッセージに移動" },
      { keys: ["g", "p"], description: "プロフィールに移動" },
      { keys: ["g", "l"], description: "リストに移動" },
      { keys: ["g", "s"], description: "設定に移動" },
    ],
  },
  {
    category: "投稿操作",
    items: [
      { keys: ["l"], description: "いいね（投稿詳細ページ）" },
      { keys: ["r"], description: "返信（投稿詳細ページ）" },
      { keys: ["t"], description: "リポスト（投稿詳細ページ）" },
      { keys: ["b"], description: "ブックマーク（投稿詳細ページ）" },
    ],
  },
];

export default function ShortcutsPage() {
  const router = useRouter();

  return (
    <div className="flex-1 border-r border-border max-w-[600px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-4 px-4 py-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="p-2 -ml-2 hover:bg-secondary rounded-full transition-colors"
            aria-label="戻る"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h2 className="text-xl font-bold">キーボードショートカット</h2>
        </div>
      </div>

      <div className="p-4">
        <p className="text-sm text-muted-foreground mb-6">
          キーボードショートカットを使用して、Musetterをより効率的に操作できます。
          <br />
          <span className="text-primary">?</span> キーを押すと、いつでもショートカット一覧を表示できます。
        </p>

        {shortcuts.map((section) => (
          <div key={section.category} className="mb-8">
            <h3 className="font-bold text-lg mb-4">{section.category}</h3>
            <div className="space-y-3">
              {section.items.map((item, index) => (
                <div
                  key={index}
                  className="flex items-center justify-between py-2 border-b border-border last:border-0"
                >
                  <span className="text-sm">{item.description}</span>
                  <div className="flex gap-1">
                    {item.keys.map((key, i) => (
                      <span key={i} className="flex items-center">
                        <kbd className="px-2 py-1 text-xs font-mono bg-secondary rounded border border-border min-w-[28px] text-center">
                          {key}
                        </kbd>
                        {i < item.keys.length - 1 && (
                          <span className="mx-1 text-muted-foreground text-xs">+</span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}

        <div className="mt-8 p-4 bg-secondary/30 rounded-lg">
          <h4 className="font-bold mb-2">ヒント</h4>
          <ul className="text-sm text-muted-foreground space-y-1">
            <li>• 2キーショートカット（g + 何か）は、最初のキーを押してから1秒以内に次のキーを押してください</li>
            <li>• 入力フィールドにフォーカスがある場合、ショートカットは無効になります</li>
            <li>• ショートカットはデスクトップブラウザでのみ動作します</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
