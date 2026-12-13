"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import { PostModal } from "@/components/feed/PostModal";

interface KeyboardShortcutsProps {
  onNewPost?: () => void;
}

export function KeyboardShortcuts({ onNewPost }: KeyboardShortcutsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [showHelp, setShowHelp] = useState(false);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  // onNewPost が渡されていないページでも n で投稿モーダルを開けるようにする
  const [showPostModal, setShowPostModal] = useState(false);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      // 入力フィールドにフォーカスがある場合は無視
      const target = e.target as HTMLElement;
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable
      ) {
        return;
      }

      const key = e.key.toLowerCase();

      // 2キーショートカット（g + 何か）
      if (pendingKey === "g") {
        setPendingKey(null);
        switch (key) {
          case "h":
            router.push("/home");
            break;
          case "e":
            router.push("/explore");
            break;
          case "n":
            router.push("/notifications");
            break;
          case "m":
            router.push("/messages");
            break;
          case "p":
            const username = localStorage.getItem("username");
            if (username) router.push(`/${username}`);
            break;
          case "l":
            router.push("/lists");
            break;
          case "i":
            router.push("/lists");
            break;
          case "s":
            router.push("/settings");
            break;
        }
        return;
      }

      // 単一キーショートカット
      switch (key) {
        case "g":
          setPendingKey("g");
          setTimeout(() => setPendingKey(null), 1000);
          break;
        case "n":
          if (!e.ctrlKey && !e.metaKey && !e.altKey) {
            if (onNewPost) {
              onNewPost();
            } else {
              setShowPostModal(true);
            }
          }
          break;
        case "/":
          e.preventDefault();
          router.push("/explore");
          break;
        case "?":
          setShowHelp((prev) => !prev);
          break;
        case "escape":
          setShowHelp(false);
          break;
      }
    },
    [router, pendingKey, onNewPost]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  return (
    <>
      <PostModal isOpen={showPostModal} onClose={() => setShowPostModal(false)} />
      {showHelp && (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50"
      onClick={() => setShowHelp(false)}
    >
      <div
        className="bg-background rounded-2xl w-full max-w-lg mx-4 max-h-[80vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <h2 className="text-xl font-bold">キーボードショートカット</h2>
          <button
            type="button"
            onClick={() => setShowHelp(false)}
            className="text-muted-foreground hover:text-foreground"
          >
            ✕
          </button>
        </div>
        <div className="p-4 overflow-y-auto max-h-[60vh]">
          <div className="space-y-4">
            <section>
              <h3 className="font-bold text-sm text-muted-foreground mb-2">アクション</h3>
              <div className="space-y-2">
                <ShortcutRow keys={["n"]} description="新しいポストを作成" />
                <ShortcutRow keys={["/"]} description="検索" />
                <ShortcutRow keys={["?"]} description="ショートカットヘルプ" />
              </div>
            </section>
            <section>
              <h3 className="font-bold text-sm text-muted-foreground mb-2">ナビゲーション</h3>
              <div className="space-y-2">
                <ShortcutRow keys={["g", "h"]} description="ホーム" />
                <ShortcutRow keys={["g", "e"]} description="話題を検索" />
                <ShortcutRow keys={["g", "n"]} description="通知" />
                <ShortcutRow keys={["g", "m"]} description="メッセージ" />
                <ShortcutRow keys={["g", "p"]} description="プロフィール" />
                <ShortcutRow keys={["g", "l"]} description="リスト" />
                <ShortcutRow keys={["g", "s"]} description="設定" />
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
      )}
    </>
  );
}

function ShortcutRow({ keys, description }: { keys: string[]; description: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm">{description}</span>
      <div className="flex gap-1">
        {keys.map((key, i) => (
          <span key={i}>
            <kbd className="px-2 py-1 text-xs font-mono bg-secondary rounded border border-border">
              {key}
            </kbd>
            {i < keys.length - 1 && <span className="mx-1 text-muted-foreground">+</span>}
          </span>
        ))}
      </div>
    </div>
  );
}
