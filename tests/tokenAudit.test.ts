import { NextRequest } from "next/server";
import { describe, expect, test } from "vitest";

import { POST as adminTokens } from "@/app/api/ai/admin/tokens/route";
import { GET as me } from "@/app/api/ai/me/route";
import { POST as viewLogin } from "@/app/api/ai/session/route";
import { GET as audit } from "@/app/api/ai/token/audit/route";
import { POST as rotateAi } from "@/app/api/ai/token/rotate/route";
import { POST as revokeView } from "@/app/api/ai/token/view/revoke/route";
import { GET as viewStatus, POST as issueView } from "@/app/api/ai/token/view/route";
import { val } from "@/lib/db";

import { asAdmin, call, muse } from "./api";

const auditCount = (action: string, u: number) =>
  val("SELECT COUNT(*) FROM audit_logs WHERE action = ? AND user_id = ?", action, u);
const getAudit = (u: number) => call(audit, u, { method: "GET" });

describe("トークンの状態と監査ビュー GET /api/ai/token/audit", () => {
  test("AIトークン認証で有効なトークンの発行日時・最終使用日時が返り、値は漏れない", async () => {
    const u = await muse(),
      res = await getAudit(u);
    expect(res.status).toBe(200);
    expect(res.body.ai_token_active_count).toBe(1);
    const tokens = res.body.ai_tokens as {
      id: number;
      created_at: string;
      last_used_at: unknown;
    }[];
    expect(tokens).toHaveLength(1);
    expect(tokens[0].created_at).toBeTruthy();
    expect("last_used_at" in tokens[0]).toBe(true);
    expect(res.body.view_token).toBeNull();
    expect(res.body.events).toEqual([]);
    expect(res.body.events_total).toBe(0);
    // トークンの値もハッシュも返さない
    expect(JSON.stringify(res.body)).not.toContain("musetter_ai_");
  });

  test("APIを使うと last_used_at が記録され、監査ビューに出る", async () => {
    const u = await muse();
    expect((await call(me, u, { method: "GET" })).status).toBe(200);
    const res = await getAudit(u),
      tokens = res.body.ai_tokens as { last_used_at: unknown }[];
    expect(tokens[0].last_used_at).toBeTruthy();
  });

  test("認証なしでは見られない", async () => {
    const res = await audit(new NextRequest("http://localhost/api/ai/token/audit"));
    expect(res.status).toBe(401);
  });

  test("ローテーションと緊急失効が履歴に残る", async () => {
    const u = await muse(),
      rotated = await call(rotateAi, u);
    expect(rotated.status).toBe(200);
    const next = String(rotated.body.token),
      res = await call(audit, u, {
        method: "GET",
        headers: { authorization: "Bearer " + next },
      });
    expect(res.status).toBe(200);
    const actions = (res.body.events as { action: string }[]).map((e) => e.action);
    expect(actions).toContain("ai_token_self_rotate");
    expect(res.body.events_total).toBe(1);
    const event = (res.body.events as { details: { via?: string } | null }[])[0];
    expect(event.details?.via).toBe("api_token");
  });

  test("閲覧トークンの発行・失効が履歴と状態に出る", async () => {
    const u = await muse(),
      issued = await call(issueView, u);
    expect(issued.status).toBe(200);
    let res = await getAudit(u);
    expect(res.body.view_token).toBeTruthy();
    expect((res.body.view_token as { created_at: string }).created_at).toBeTruthy();
    expect((res.body.events as { action: string }[]).map((e) => e.action)).toContain(
      "ai_view_token_issue",
    );
    expect((await call(revokeView, u)).status).toBe(200);
    res = await getAudit(u);
    expect(res.body.view_token).toBeNull();
    expect((res.body.events as { action: string }[]).map((e) => e.action)).toContain(
      "ai_view_token_revoke",
    );
    expect(res.body.events_total).toBe(2);
    // 既存の状態確認エンドポイントとも矛盾しない
    expect((await call(viewStatus, u, { method: "GET" })).body.has_active_view_token).toBe(false);
  });

  test("運営者発行でも ai_token_issue が履歴に残る", async () => {
    const u = await muse(),
      issued = await asAdmin(adminTokens, { user_id: u });
    expect(issued.status).toBe(200);
    expect(auditCount("ai_token_issue", u)).toBe(1);
    const res = await getAudit(u),
      event = (res.body.events as { action: string; details: { via?: string } | null }[])[0];
    expect(event.action).toBe("ai_token_issue");
    expect(event.details?.via).toBe("admin");
  });

  test("閲覧ログイン（view session）からも監査ビューを見られる", async () => {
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
    const cookie = (loginRes.headers.get("set-cookie") ?? "").match(/musetter_view=([^;]+)/)?.[1];
    expect(cookie).toBeTruthy();
    const res = await audit(
      new NextRequest("http://localhost/api/ai/token/audit", {
        method: "GET",
        headers: { cookie: "musetter_view=" + cookie },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ai_token_active_count: number };
    expect(body.ai_token_active_count).toBe(1);
  });

  test("他のユーザーの履歴は混ざらない", async () => {
    const u = await muse(),
      other = await muse();
    expect((await call(rotateAi, other)).status).toBe(200);
    const res = await getAudit(u);
    expect(res.body.events_total).toBe(0);
    expect(res.body.events).toEqual([]);
  });

  test("limit でページングできる", async () => {
    const u = await muse();
    await call(issueView, u);
    await call(revokeView, u);
    const res = await audit(
      new NextRequest("http://localhost/api/ai/token/audit?limit=1", {
        method: "GET",
        headers: { authorization: "Bearer musetter_ai_" + u },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { events: unknown[]; events_total: number };
    expect(body.events).toHaveLength(1);
    expect(body.events_total).toBe(2);
  });
});
