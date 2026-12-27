import { admin, adminTarget, fail, made, need, str, val, type In, isId } from "@/lib/ai";
import { addCoins } from "@/lib/models/wallet";

export const POST = admin((b: In<"user_id" | "username" | "user" | "amount" | "reason">) => {
  const user_id = adminTarget(b, b.user),
    { amount } = b;
  need(
    typeof amount === "number" && isId(amount) && amount <= 1_000_000,
    "amount は1〜1000000の整数です",
  );
  const reason = str(b.reason).slice(0, 200),
    transaction_type = "admin_grant";
  const username =
    val("SELECT username FROM users WHERE id = ?", user_id) ??
    fail("ユーザーが見つかりません", 404);
  return made({
    granted: true,
    user_id,
    username,
    amount,
    balance: addCoins(
      user_id,
      amount,
      transaction_type,
      reason ? `管理者付与: ${reason}` : "管理者付与",
    ),
    transaction_type,
  });
});
