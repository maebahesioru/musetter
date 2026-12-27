import { NextRequest } from "next/server";
import { describe, expect, test } from "vitest";

import { GET as me } from "@/app/api/ai/me/route";
import { POST as viewLogin } from "@/app/api/ai/session/route";
import { POST as revoke } from "@/app/api/ai/token/revoke/route";
import { POST as rotate } from "@/app/api/ai/token/rotate/route";
import { rows, val } from "@/lib/db";

import { call, muse } from "./api";

const bearerOf = (token: string) => ({ authorization: "Bearer " + token });
const activeTokens = (u: number) =>
  val("SELECT COUNT(*) FROM ai_tokens WHERE user_id = ? AND revoked_at IS NULL", u);
const auditCount = (action: string, u: number) =>
  val("SELECT COUNT(*) FROM audit_logs WHERE action = ? AND user_id = ?", action, u);

describe("セルフサービスローテーション POST /api/ai/token/rotate", () => {
  test("現在のトークンで新しいトークンが発行され、旧トークンは即時失効する", async () => {
    const u = await muse(),
      oldToken = "musetter_ai_" + u,
      res = await call(rotate, u);
    expect(res.status).toBe(200);
    expect(res.body.rotated).toBe(true);
    expect(res.body.revoked_count).toBe(1);
    const next = String(res.body.token);
    expect(next.startsWith("musetter_ai_")).toBe(true);
    expect(next).not.toBe(oldToken);
    expect(activeTokens(u)).toBe(1);
    // 旧トークンはもう使えない
    expect((await call(me, u, { method: "GET" })).status).toBe(401);
    // 新トークンは使える
    const withNew = await call(me, u, { method: "GET", headers: bearerOf(next) });
    expect(withNew.status).toBe(200);
    expect(auditCount("ai_token_self_rotate", u)).toBe(1);
  });

  test("認証なしでは実行できない", async () => {
    const res = await rotate(
      new NextRequest("http://localhost/api/ai/token/rotate", { method: "POST", body: "{}" }),
    );
    expect(res.status).toBe(401);
  });
});

describe("緊急失効 POST /api/ai/token/revoke", () => {
  test("AIトークン認証で全トークンが失効し、監査ログが残る", async () => {
    const u = await muse(),
      res = await call(revoke, u);
    expect(res.status).toBe(200);
    expect(res.body.revoked).toBe(true);
    expect(res.body.revoked_count).toBe(1);
    expect(activeTokens(u)).toBe(0);
    expect((await call(me, u, { method: "GET" })).status).toBe(401);
    expect(auditCount("ai_token_emergency_revoke", u)).toBe(1);
    expect(
      rows(
        "SELECT details FROM audit_logs WHERE action = 'ai_token_emergency_revoke' AND user_id = ?",
        u,
      )[0].details,
    ).toContain("api_token");
  });

  test("閲覧ログイン（view session）からも失効でき、セッションも切れる", async () => {
    const u = await muse(),
      token = "musetter_ai_" + u,
      loginRes = await viewLogin(
        new NextRequest("http://localhost/api/ai/session", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token }),
        }),
      );
    expect(loginRes.status).toBe(200);
    const cookie = loginRes.headers.get("set-cookie") ?? "",
      view = cookie.match(/musetter_view=([^;]+)/)?.[1];
    expect(view).toBeTruthy();
    const res = await revoke(
      new NextRequest("http://localhost/api/ai/token/revoke", {
        method: "POST",
        headers: { cookie: "musetter_view=" + view, "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(res.status).toBe(200);
    expect(activeTokens(u)).toBe(0);
    // ローテーションは閲覧ログインからは実行できない（失効済みトークンでは認証自体が落ちる）
    const rotateRes = await rotate(
      new NextRequest("http://localhost/api/ai/token/rotate", {
        method: "POST",
        headers: { cookie: "musetter_view=" + view, "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(rotateRes.status).toBe(401);
  });

  test("閲覧ログインではローテーションできない（失効はできる）", async () => {
    const u = await muse(),
      token = "musetter_ai_" + u,
      loginRes = await viewLogin(
        new NextRequest("http://localhost/api/ai/session", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token }),
        }),
      ),
      view = (loginRes.headers.get("set-cookie") ?? "").match(/musetter_view=([^;]+)/)?.[1],
      res = await rotate(
        new NextRequest("http://localhost/api/ai/token/rotate", {
          method: "POST",
          headers: { cookie: "musetter_view=" + view, "content-type": "application/json" },
          body: "{}",
        }),
      );
    expect(res.status).toBe(403);
    // ローテーションされず、元のトークンはまだ有効
    expect(activeTokens(u)).toBe(1);
    expect((await call(me, u, { method: "GET" })).status).toBe(200);
  });
});
