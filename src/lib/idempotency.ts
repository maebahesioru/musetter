import { createHash } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";

import { Halt, need, one, run, saveDb, tx } from "./db";
import { dig, isRecord } from "./json";

const canon = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(canon).join(",")}]`
    : isRecord(v)
      ? `{${Object.keys(v)
          .filter((k) => k !== "idempotency_key")
          .sort()
          .map((k) => JSON.stringify(k) + ":" + canon(v[k]))
          .join(",")}}`
      : (JSON.stringify(v) ?? "null");

export const idemKey = (r: NextRequest, b: object = {}) => {
  const raw = r.headers.get("idempotency-key") ?? dig(b, "idempotency_key");
  if (typeof raw !== "string") return;
  const key = raw.trim();
  need(
    /^[\w-]{8,128}$/.test(key),
    "Idempotency-Key は8〜128文字の英数字・ハイフン・アンダースコアで指定してください",
  );
  return key;
};

export const checkIdempotency = (r: NextRequest, u: number, scope: string, b: object) => {
  const key = idemKey(r, b),
    hash = createHash("sha256").update(canon(b)).digest("hex"),
    old =
      key &&
      one(
        "SELECT * FROM idempotency_keys WHERE user_id = ? AND scope = ? AND idempotency_key = ?",
        u,
        scope,
        key,
      );
  if (old) {
    need(
      old.request_hash === hash,
      "同じ Idempotency-Key で異なる内容が送信されました",
      409,
      "idempotency_conflict",
    );
    const saved: unknown = JSON.parse(old.response_json);
    throw new Halt(() =>
      NextResponse.json(
        { ...(isRecord(saved) && saved), duplicate: true },
        { status: old.response_status },
      ),
    );
  }
  return (status: number, work: () => object) => {
    const data = tx(() => {
      const result = work();
      if (key)
        run(
          "INSERT OR IGNORE INTO idempotency_keys (user_id, scope, idempotency_key, request_hash, response_status, response_json) VALUES (?, ?, ?, ?, ?, ?)",
          u,
          scope,
          key,
          hash,
          status,
          JSON.stringify(result),
        );
      return result;
    });
    saveDb();
    return NextResponse.json(data, { status });
  };
};
