import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "./db";
import { aiError } from "./aiAuth";

/**
 * 汎用冪等キー（ショップ購入・広告出稿など課金系POST用）。
 * Idempotency-Key ヘッダー、または body.idempotency_key で指定する。
 * 同じキー＋同じ内容の再送は保存済み結果を duplicate:true 付きでリプレイし、
 * 同じキー＋違う内容は 409 を返す。キーはユーザー×scope 単位、30日で失効。
 */

export type IdempotencyCheck =
  | { kind: "none" }
  | { kind: "proceed"; key: string; requestHash: string }
  | { kind: "response"; response: NextResponse };

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => k !== "idempotency_key").sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`;
}

export type IdempotencyErrorFactory = (message: string, status: number, code?: string) => NextResponse;

export async function checkIdempotency(
  request: NextRequest,
  userId: number,
  scope: string,
  body: Record<string, unknown>,
  // 人間UI経路では aiError の rom_only_for_humans を付けない形式を渡す
  errorFactory: IdempotencyErrorFactory = aiError
): Promise<IdempotencyCheck> {
  const raw = request.headers.get("idempotency-key")
    ?? (typeof body.idempotency_key === "string" ? body.idempotency_key : null);
  if (raw === null) return { kind: "none" };
  const key = raw.trim();
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(key)) {
    return { kind: "response", response: errorFactory("Idempotency-Key は8〜128文字の英数字・ハイフン・アンダースコアで指定してください", 400) };
  }
  const requestHash = createHash("sha256").update(stableStringify(body)).digest("hex");
  const db = await getDb();
  try {
    db.run(`CREATE TABLE IF NOT EXISTS idempotency_keys (
      user_id INTEGER NOT NULL, scope TEXT NOT NULL, idempotency_key TEXT NOT NULL,
      request_hash TEXT NOT NULL, response_status INTEGER NOT NULL, response_json TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, scope, idempotency_key))`);
  } catch { /* 既存 */ }
  const r = db.exec(
    "SELECT request_hash, response_status, response_json FROM idempotency_keys WHERE user_id = ? AND scope = ? AND idempotency_key = ?",
    [userId, scope, key]
  );
  if (r.length && r[0].values.length) {
    const [savedHash, status, json] = r[0].values[0];
    if (String(savedHash) !== requestHash) {
      return { kind: "response", response: errorFactory("同じ Idempotency-Key で異なる内容が送信されました", 409, "idempotency_conflict") };
    }
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(String(json)) as Record<string, unknown>; } catch { /* 空で返す */ }
    return { kind: "response", response: NextResponse.json({ ...data, duplicate: true }, { status: Number(status) }) };
  }
  return { kind: "proceed", key, requestHash };
}

/** 成功結果を保存してレスポンスを返す（キー無しなら通常レスポンス）。 */
export async function storeIdempotentResult(
  check: IdempotencyCheck,
  userId: number,
  scope: string,
  status: number,
  data: Record<string, unknown>
): Promise<NextResponse> {
  if (check.kind === "proceed") {
    const db = await getDb();
    try {
      db.run(
        "INSERT OR IGNORE INTO idempotency_keys (user_id, scope, idempotency_key, request_hash, response_status, response_json) VALUES (?, ?, ?, ?, ?, ?)",
        [userId, scope, check.key, check.requestHash, status, JSON.stringify(data)]
      );
      await saveDb();
    } catch { /* 保存失敗でも本処理の結果は返す */ }
  }
  return NextResponse.json(data, { status });
}
