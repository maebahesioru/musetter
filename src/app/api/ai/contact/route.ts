import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { sanitizeContent, isValidEmail } from "@/lib/sanitize";

// お問い合わせ送信（UIの/contact相当）{ category, subject, message, email? }
export async function POST(request: NextRequest) {
  const auth = await requireAi(request, "write", 5);
  if (!isAiAuth(auth)) return auth;
  const body = await readJson(request);
  const category = typeof body.category === "string" ? body.category : "other";
  if (!["bug", "feature", "account", "abuse", "other"].includes(category)) return aiError("category が不正です", 400);
  const subject = sanitizeContent(typeof body.subject === "string" ? body.subject : "").slice(0, 200);
  const message = sanitizeContent(typeof body.message === "string" ? body.message : "").slice(0, 2000);
  if (!subject || !message) return aiError("subject と message が必要です", 400);
  const email = typeof body.email === "string" && body.email ? body.email : `${auth.username}@musetter.invalid`;
  if (!isValidEmail(email)) return aiError("email が不正です", 400);
  const db = await getDb();
  db.run("INSERT INTO contacts (email, category, subject, message) VALUES (?, ?, ?, ?)", [email, category, subject, message]);
  await saveDb();
  return NextResponse.json({ success: true, message: "お問い合わせを受け付けました" }, { status: 201 });
}
