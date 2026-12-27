import { idemKey } from "@/lib/idempotency";
import { createNotification } from "@/lib/models/notification";
import { sendCoins } from "@/lib/models/wallet";
import { act, limit, need, type In, fail } from "@/lib/open";
import { isBlockedBetween } from "@/lib/privacy";

export const send = (
  tip: boolean,
  log: string,
  many: string,
  missing: string,
  whole: string,
  blocked: string,
  target: (
    b: In<"postId" | "receiverUsername">,
    u: number,
  ) => [to: () => number | undefined, post?: number],
) =>
  act(
    log,
    (u, b: In<"amount" | "message" | "postId" | "receiverUsername">, { r }) => {
      const kind = tip ? "tip" : "transfer",
        { amount: raw, message } = b,
        amount = Number(raw);
      limit(`${kind}:${u}`, 10, many);
      const key = idemKey(r);
      need((tip ? b.postId : b.receiverUsername) && raw, missing);
      need(amount > 0 && amount < Infinity, "有効な金額を入力してください");
      need(Number.isInteger(amount), whole);
      const [find, post] = target(b, u);
      need(message == null || typeof message === "string", "メッセージは文字列で指定してください");
      const text = message?.trim().slice(0, 200),
        to = find() ?? fail("ユーザーが見つかりません", 404);
      need(!isBlockedBetween(u, to), blocked, 403);
      const { duplicate = false } = sendCoins(tip, u, to, amount, text, key, post);
      if (!duplicate)
        createNotification(
          to,
          u,
          kind,
          post,
          undefined,
          tip ? { amount } : { amount, message: text ?? null },
        );
      return {
        message: `${amount}ムセコインを${tip ? "チップ" : "送金"}しました`,
        amount,
        duplicate,
      };
    },
    "サーバーエラー",
  );
