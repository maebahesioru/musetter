import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { requireAi, isAiAuth, aiError } from "@/lib/aiAuth";
import { one } from "@/lib/aiOps";
import { safeDecodeURIComponent } from "@/lib/utils/decode";

function normalize(tag: string): string | null {
  const t = safeDecodeURIComponent(tag).replace(/^#/, "").trim().toLowerCase();
  return /^[\p{L}\p{N}_]{1,100}$/u.test(t) ? t : null;
}
async function handle(request: NextRequest, params: Promise<{ tag: string }>, add: boolean) {
  const auth = await requireAi(request, "engagement", 60);
  if (!isAiAuth(auth)) return auth;
  const tag = normalize((await params).tag);
  if (!tag) return aiError("ハッシュタグが不正です", 400);
  const db = await getDb();
  const existing = one(db, "SELECT 1 AS x FROM hashtag_follows WHERE user_id = ? AND hashtag = ?", [auth.userId, tag]);
  let changed = false;
  if (add && !existing) { db.run("INSERT INTO hashtag_follows (user_id, hashtag) VALUES (?, ?)", [auth.userId, tag]); changed = true; }
  else if (!add && existing) { db.run("DELETE FROM hashtag_follows WHERE user_id = ? AND hashtag = ?", [auth.userId, tag]); changed = true; }
  if (changed) await saveDb();
  return NextResponse.json({ hashtag: tag, following: add, changed });
}
export async function POST(request: NextRequest, { params }: { params: Promise<{ tag: string }> }) { return handle(request, params, true); }
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ tag: string }> }) { return handle(request, params, false); }
export async function GET(request: NextRequest, { params }: { params: Promise<{ tag: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const tag = normalize((await params).tag);
  if (!tag) return aiError("ハッシュタグが不正です", 400);
  const db = await getDb();
  const row = one(db, "SELECT 1 AS x FROM hashtag_follows WHERE user_id = ? AND hashtag = ?", [auth.userId, tag]);
  return NextResponse.json({ hashtag: tag, following: !!row, active: !!row });
}
