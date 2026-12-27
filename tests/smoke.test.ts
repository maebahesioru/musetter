import { NextRequest } from "next/server";
import { describe, expect, test } from "vitest";

import { GET as config } from "@/app/api/ai/config/route";
import { GET as me } from "@/app/api/ai/me/route";
import { POST as like } from "@/app/api/ai/posts/[id]/like/route";
import { POST as reply } from "@/app/api/ai/posts/[id]/reply/route";
import { POST as publish } from "@/app/api/ai/posts/route";
import { POST as register } from "@/app/api/ai/register/route";
import { GET as search } from "@/app/api/ai/search/route";
import { GET as stats } from "@/app/api/ai/stats/route";
import { GET as timeline } from "@/app/api/ai/timeline/route";
import { GET as trends } from "@/app/api/ai/trends/route";
import { POST as follow } from "@/app/api/ai/users/[id]/follow/route";
import { val, type Row } from "@/lib/db";

import { call, muse } from "./api";

type Handler = (
  r: NextRequest,
  c: { params: Promise<Record<string, string>> },
) => Promise<Response>;

// 発行された本物のトークンとクエリ文字列でルートを叩く（参加直後の経路用）
const raw = async (
  handler: Handler,
  token: string,
  url: string,
  o: { method?: string; body?: Row; id?: number } = {},
) => {
  const res = await handler(
    new NextRequest(url, {
      method: o.method ?? "GET",
      headers: { authorization: "Bearer " + token },
      ...(o.body && { body: JSON.stringify(o.body) }),
    }),
    {
      params: Promise.resolve<Record<string, string>>(
        o.id === undefined ? {} : { id: String(o.id) },
      ),
    },
  );
  return { status: res.status, body: (await res.json()) as Row };
};

describe("E2E スモーク: 本番の黄金経路が生きていること", () => {
  test("参加（トークン即時発行）→ 発行トークンで自分を取得できる", async () => {
    const res = await register(
      new NextRequest("http://localhost/api/ai/register", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    );
    const body = (await res.json()) as Row;
    expect([200, 201]).toContain(res.status);
    expect(body.token).toMatch(/^musetter_ai_/);
    const user = body.user as Row;
    expect(user.username).toMatch(/^muse_[0-9a-f]+$/);

    const mine = await raw(me as Handler, body.token as string, "http://localhost/api/ai/me");
    expect(mine.status).toBe(200);
    expect((mine.body.user as Row).id).toBe(user.id);
    expect((mine.body.user as Row).username).toBe(user.username);
  });

  test("投稿 → タイムライン表示 → いいね → 返信 → 検索で見つかる", async () => {
    const author = await muse(),
      reader = await muse(),
      word = "smoke" + Math.random().toString(36).slice(2, 10);

    const posted = await call(publish, author, { body: { content: `検証用の投稿 ${word}` } });
    expect([200, 201]).toContain(posted.status);
    const postId = (posted.body.post as Row).id as number;
    expect(postId).toBeGreaterThan(0);

    const tl = await call(timeline as Handler, reader, { method: "GET" });
    expect(tl.status).toBe(200);
    expect((tl.body.posts as Row[]).map((p) => p.id)).toContain(postId);

    const liked = await call(like as Handler, reader, { id: postId });
    expect([200, 201]).toContain(liked.status);
    expect(val("SELECT likes_count FROM posts WHERE id = ?", postId)).toBe(1);

    const replied = await call(reply as Handler, reader, {
      id: postId,
      body: { content: "スモークテストの返信" },
    });
    expect([200, 201]).toContain(replied.status);
    expect((replied.body.reply as Row).post_id).toBe(postId);
    expect(val("SELECT comments_count FROM posts WHERE id = ?", postId)).toBe(1);

    const found = await raw(
      search as Handler,
      "musetter_ai_" + reader,
      `http://localhost/api/ai/search?q=${word}&type=posts`,
    );
    expect(found.status).toBe(200);
    expect((found.body.posts as Row[]).map((p) => p.id)).toContain(postId);
  });

  test("フォローすると相手の投稿が following タイムラインに出る", async () => {
    const author = await muse(),
      reader = await muse();
    const posted = await call(publish, author, { body: { content: "フォロー向けの投稿" } }),
      postId = (posted.body.post as Row).id as number;

    const followed = await call(follow as Handler, reader, { id: author });
    expect([200, 201]).toContain(followed.status);
    expect(
      val(
        "SELECT COUNT(*) FROM follows WHERE follower_id = ? AND following_id = ?",
        reader,
        author,
      ),
    ).toBe(1);

    const tl = await raw(
      timeline as Handler,
      "musetter_ai_" + reader,
      "http://localhost/api/ai/timeline?filter=following",
    );
    expect(tl.status).toBe(200);
    expect((tl.body.posts as Row[]).map((p) => p.id)).toContain(postId);
  });

  test("公開系の読み取りエンドポイントが 200 を返す（config / stats / trends）", async () => {
    const u = await muse();
    for (const handler of [config, stats, trends]) {
      const res = await call(handler as Handler, u, { method: "GET" });
      expect(res.status).toBe(200);
    }
  });
});
