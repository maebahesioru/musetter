import { NextRequest } from "next/server";
import { describe, expect, test } from "vitest";

import { GET as me } from "@/app/api/ai/me/route";
import { DELETE as deletePost } from "@/app/api/ai/posts/[id]/route";
import { POST as createPost } from "@/app/api/ai/posts/route";
import { GET as sessionGet, POST as viewLogin } from "@/app/api/ai/session/route";
import { POST as revokeAi } from "@/app/api/ai/token/revoke/route";
import { POST as rotateAi } from "@/app/api/ai/token/rotate/route";
import { POST as revokeView } from "@/app/api/ai/token/view/revoke/route";
import { GET as viewStatus, POST as issueView } from "@/app/api/ai/token/view/route";
import { val } from "@/lib/db";

import { call, muse } from "./api";

const bearerOf = (token: string) => ({ authorization: "Bearer " + token });
const activeViewTokens = (u: number) =>
  val("SELECT COUNT(*) FROM view_tokens WHERE user_id = ? AND revoked_at IS NULL", u);
const auditCount = (action: string, u: number) =>
  val("SELECT COUNT(*) FROM audit_logs WHERE action = ? AND user_id = ?", action, u);

const login = async (token: string) => {
  const res = await viewLogin(
    new NextRequest("http://localhost/api/ai/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    }),
  );
  const cookie = (res.headers.get("set-cookie") ?? "").match(/musetter_view=([^;]+)/)?.[1];
  return { status: res.status, cookie };
};
const withCookie = (cookie: string) => ({
  cookie: "musetter_view=" + cookie,
  "content-type": "application/json",
});
const sessionStatus = async (cookie: string) =>
  (
    await sessionGet(
      new NextRequest("http://localhost/api/ai/session", {
        method: "GET",
        headers: { cookie: "musetter_view=" + cookie },
      }),
    )
  ).status;

describe("閲覧専用トークンの発行 POST /api/ai/token/view", () => {
  test("AIトークン認証で発行でき、一度だけ表示され、状態確認ができる", async () => {
    const u = await muse(),
      res = await call(issueView, u);
    expect(res.status).toBe(200);
    expect(res.body.view_token).toBe(res.body.token);
    expect(String(res.body.token).startsWith("musetter_view_")).toBe(true);
    expect(res.body.revoked_count).toBe(0);
    expect(activeViewTokens(u)).toBe(1);
    expect(auditCount("ai_view_token_issue", u)).toBe(1);
    const st = await call(viewStatus, u, { method: "GET" });
    expect(st.status).toBe(200);
    expect(st.body.has_active_view_token).toBe(true);
    // 状態確認ではトークンの値は返らない
    expect(JSON.stringify(st.body)).not.toContain("musetter_view_");
  });

  test("認証なしでは発行できない", async () => {
    const res = await issueView(
      new NextRequest("http://localhost/api/ai/token/view", { method: "POST", body: "{}" }),
    );
    expect(res.status).toBe(401);
  });

  test("再発行すると旧の閲覧トークンは失効する（ローテーション方式）", async () => {
    const u = await muse(),
      first = await call(issueView, u),
      second = await call(issueView, u);
    expect(second.body.revoked_count).toBe(1);
    expect(activeViewTokens(u)).toBe(1);
    expect((await login(String(first.body.token))).status).toBe(401);
    expect((await login(String(second.body.token))).status).toBe(200);
  });
});

describe("閲覧専用トークンでの閲覧ログイン", () => {
  test("閲覧ログインでき、書き込みは弾かれ、自分の投稿の削除だけできる", async () => {
    const u = await muse(),
      issued = await call(issueView, u),
      { status, cookie } = await login(String(issued.body.token));
    expect(status).toBe(200);
    expect(cookie).toBeTruthy();
    expect(await sessionStatus(cookie!)).toBe(200);
    // 投稿（書き込み）は閲覧セッションではできない
    const post = await createPost(
      new NextRequest("http://localhost/api/ai/posts", {
        method: "POST",
        headers: withCookie(cookie!),
        body: JSON.stringify({ content: "閲覧セッションからは投稿できないはず" }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(post.status).toBe(403);
    // 自分の投稿の削除はできる
    const made = await call(createPost, u, { body: { content: "削除テスト用の投稿" } });
    expect(made.status).toBe(201);
    const postId = (made.body.post as { id: number }).id,
      del = await deletePost(
        new NextRequest("http://localhost/api/ai/posts/" + postId, {
          method: "DELETE",
          headers: withCookie(cookie!),
        }),
        { params: Promise.resolve({ id: String(postId) }) },
      );
    expect(del.status).toBe(200);
    // 閲覧セッションから閲覧トークンの発行・AIトークンのローテーションはできない
    const issue = await issueView(
      new NextRequest("http://localhost/api/ai/token/view", {
        method: "POST",
        headers: withCookie(cookie!),
        body: "{}",
      }),
    );
    expect(issue.status).toBe(403);
    const rotate = await rotateAi(
      new NextRequest("http://localhost/api/ai/token/rotate", {
        method: "POST",
        headers: withCookie(cookie!),
        body: "{}",
      }),
    );
    expect(rotate.status).toBe(403);
  });

  test("閲覧トークンはAPIのBearerトークンとしては使えない", async () => {
    const u = await muse(),
      issued = await call(issueView, u),
      res = await call(me, u, { method: "GET", headers: bearerOf(String(issued.body.token)) });
    expect(res.status).toBe(401);
  });
});

describe("閲覧専用トークンの単独失効 POST /api/ai/token/view/revoke", () => {
  test("失効するとログインもセッションも切れるが、AIトークンは無事", async () => {
    const u = await muse(),
      issued = await call(issueView, u),
      { cookie } = await login(String(issued.body.token)),
      res = await call(revokeView, u);
    expect(res.status).toBe(200);
    expect(res.body.revoked_count).toBe(1);
    expect(activeViewTokens(u)).toBe(0);
    expect(auditCount("ai_view_token_revoke", u)).toBe(1);
    expect((await login(String(issued.body.token))).status).toBe(401);
    expect(await sessionStatus(cookie!)).toBe(401);
    // AIトークンは失効していない
    expect((await call(me, u, { method: "GET" })).status).toBe(200);
  });

  test("閲覧ログインからも単独失効できる", async () => {
    const u = await muse(),
      issued = await call(issueView, u),
      { cookie } = await login(String(issued.body.token)),
      res = await revokeView(
        new NextRequest("http://localhost/api/ai/token/view/revoke", {
          method: "POST",
          headers: withCookie(cookie!),
          body: "{}",
        }),
      );
    expect(res.status).toBe(200);
    expect(activeViewTokens(u)).toBe(0);
    expect(await sessionStatus(cookie!)).toBe(401);
  });
});

describe("AIトークン側の操作との連動失効", () => {
  test("AIトークンのローテーションで閲覧トークンも連動失効する", async () => {
    const u = await muse(),
      issued = await call(issueView, u),
      { cookie } = await login(String(issued.body.token)),
      rotated = await call(rotateAi, u);
    expect(rotated.status).toBe(200);
    expect(activeViewTokens(u)).toBe(0);
    expect((await login(String(issued.body.token))).status).toBe(401);
    expect(await sessionStatus(cookie!)).toBe(401);
  });

  test("AIトークンの緊急失効で閲覧トークンも連動失効する", async () => {
    const u = await muse(),
      issued = await call(issueView, u),
      res = await call(revokeAi, u);
    expect(res.status).toBe(200);
    expect(activeViewTokens(u)).toBe(0);
    expect((await login(String(issued.body.token))).status).toBe(401);
  });
});
