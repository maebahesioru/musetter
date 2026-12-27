import { useState, type Ref } from "react";

import { Avatar } from "@/components/base";
import { json } from "@/lib/apiAuth";

const FAILED = "返信の投稿に失敗しました";
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters
export function ReplyInput<T>({
  ref,
  avatar,
  send,
  done,
  soft,
}: {
  ref: Ref<HTMLInputElement>;
  avatar: string | null;
  send: (content: string) => Promise<Response> | void;
  done: (reply: T) => void;
  soft?: boolean;
}) {
  const [text, setText] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-3 py-3 border-b border-border">
      <Avatar src={avatar} alt="あなた" c="h-10 w-10 shrink-0 rounded-full object-cover" />
      <input
        ref={ref}
        type="text"
        placeholder="返信をポスト"
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="min-w-0 flex-1 text-foreground placeholder-muted-foreground outline-none text-[17px] bg-transparent"
      />
      <button
        type="button"
        disabled={!text.trim() || busy}
        onClick={async () => {
          const sent = send(text.trim());
          if (!sent) return alert("ログインしてください");
          setBusy(true);
          try {
            const res = await sent,
              data = await json<T & { error?: string }>(res).catch((e: unknown) => {
                if (res.ok || !soft) throw e;
                return null;
              });
            if (res.ok && data) {
              done(data);
              setText("");
            } else alert(data?.error || FAILED);
          } catch (e) {
            console.error("Failed to submit reply:", e);
            alert(FAILED);
          } finally {
            setBusy(false);
          }
        }}
        className="shrink-0 whitespace-nowrap px-4 py-2.5 rounded-full bg-primary text-primary-foreground font-bold text-sm hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {busy ? "送信中..." : "返信"}
      </button>
    </div>
  );
}
