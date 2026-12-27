import { getClientIp } from "@/lib/auth";
import { api, input, limit, need, run, saveDb } from "@/lib/open";
import { isValidEmail, sanitizeContent } from "@/lib/sanitize";

export const POST = api(
  "Contact form error:",
  async (r) => {
    limit(
      `contact:${getClientIp(r)}`,
      5,
      "お問い合わせが多すぎます。しばらく待ってから再試行してください。",
      3600000,
    );
    const { email, category, subject, message } = await input(r);
    need(email && category && subject && message, "すべての項目を入力してください");
    need(
      typeof email === "string" && isValidEmail(email),
      "有効なメールアドレスを入力してください",
    );
    need(
      typeof subject === "string" && typeof message === "string",
      "件名と本文は文字列で入力してください",
    );
    need(
      typeof category === "string" &&
        ["bug", "feature", "account", "abuse", "other"].includes(category),
      "無効なカテゴリです",
    );
    run(
      "INSERT INTO contacts (email, category, subject, message) VALUES (?, ?, ?, ?)",
      email,
      category,
      sanitizeContent(subject).slice(0, 200),
      sanitizeContent(message).slice(0, 2000),
    );
    saveDb();
    return {
      success: true,
      message: "お問い合わせを受け付けました。内容を確認の上、ご連絡いたします。",
    };
  },
  "お問い合わせの送信に失敗しました",
);
