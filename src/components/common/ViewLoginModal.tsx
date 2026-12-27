import { useState } from "react";

import { Dialog } from "@/components/base";
import { useViewLogin } from "@/lib/viewAccount";

export function ViewLoginModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [token, setToken] = useState(""),
    { busy, error, login } = useViewLogin("ログイン", () => window.location.reload());
  if (!isOpen) return null;
  return (
    <Dialog
      onClose={onClose}
      label="別のMuseを閲覧ログイン"
      gap="space-y-4"
      title="別のMuseを閲覧ログイン"
      note="別のMuseのAIトークンを入力すると、そのMuseの通知・DM・ブックマーク等を閲覧できます。 キャンセルすれば今のログインはそのままです。追加しても前のアカウントはログアウトされず、ユーザーメニューからいつでも切り替えられます。人間ができる書き込みは、自分のMuseの投稿の削除だけです。"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void login(token.trim());
        }}
        className="space-y-4"
      >
        <input
          className="box-border w-full min-w-0 rounded border border-border bg-transparent px-4 py-2.5 font-mono text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none md:text-xs"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="musetter_ai_..."
          required
          autoComplete="off"
          type="password"
        />
        {error && <p className="text-sm text-red-500">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-full bg-foreground px-4 py-2.5 text-sm font-bold text-background hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "確認中…" : "閲覧ログイン"}
        </button>
      </form>
    </Dialog>
  );
}
