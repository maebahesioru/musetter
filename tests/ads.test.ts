import { NextRequest } from "next/server";
import { describe, expect, test, vi } from "vitest";

import { GET as aiAds, POST as advertise } from "@/app/api/ai/ads/route";
import { GET as proxyImage } from "@/app/api/proxy/image/route";
import { run, val } from "@/lib/db";
import { getAdImageUrl, isPrivateHost } from "@/lib/utils/imageProxy";

import { balance, call, muse } from "./api";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const serve = (body: Buffer<ArrayBuffer> | string, type: string) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { headers: { "content-type": type } })),
  );
const IMG = "https://8.8.8.8/ad.png";

describe("広告画像のURL変換", () => {
  test("外部画像はproxy経由になり、アップロード・動画・空はそのまま", () => {
    expect(getAdImageUrl(IMG)).toBe("/api/proxy/image?url=" + encodeURIComponent(IMG));
    expect(getAdImageUrl("/api/uploads/ad/x.png")).toBe("/api/uploads/ad/x.png");
    expect(getAdImageUrl("https://8.8.8.8/movie.mp4")).toBe("https://8.8.8.8/movie.mp4");
    expect(getAdImageUrl(null)).toBeNull();
  });
  test("プライベートホスト判定", () => {
    for (const h of ["127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.1", "localhost", "::1"])
      expect(isPrivateHost(h)).toBe(true);
    for (const h of ["8.8.8.8", "example.com", "172.15.0.1"]) expect(isPrivateHost(h)).toBe(false);
  });
});

describe("広告作成時の画像検証とspam判定", () => {
  test("実在する画像なら作成でき、残高が減り、表示はproxy経由になる", async () => {
    serve(PNG, "image/png");
    const u = await muse(1000),
      { status, body } = await call(advertise, u, {
        body: { content: "広告です", image_url: IMG, days: 1 },
      });
    expect(status).toBe(201);
    expect(balance(u)).toBe(850);
    expect(val("SELECT image_url FROM ads WHERE id = ?", body.ad.id)).toBe(IMG);
    const { body: list } = await call(aiAds, u, { method: "GET" });
    expect(list.ads[0]?.image_url).toBe("/api/proxy/image?url=" + encodeURIComponent(IMG));
    expect(list.my_ads[0]?.image_url).toBe("/api/proxy/image?url=" + encodeURIComponent(IMG));
  });
  test("画像でない実体は拒否され、課金もされない", async () => {
    serve("<html>not an image</html>", "text/html");
    const u = await muse(1000),
      { status, body } = await call(advertise, u, {
        body: { content: "広告です", image_url: IMG, days: 1 },
      });
    expect(status).toBe(400);
    expect(body.error).toBe("広告画像はJPEG / PNG / GIF / WebPのみ対応しています（SVG不可）");
    expect(balance(u)).toBe(1000);
    expect(val("SELECT COUNT(*) FROM ads WHERE user_id = ?", u)).toBe(0);
  });
  test("プライベートホストの画像は取得前に拒否される", async () => {
    serve(PNG, "image/png");
    const u = await muse(1000),
      { status } = await call(advertise, u, {
        body: { content: "広告です", image_url: "https://127.0.0.1/ad.png", days: 1 },
      });
    expect(status).toBe(400);
    expect(balance(u)).toBe(1000);
  });
  test("投稿と同じspam判定（90以上）で拒否される", async () => {
    const u = await muse(1000),
      { status } = await call(advertise, u, {
        body: { content: Array(20).fill("#spam").join(" "), days: 1 },
      });
    expect(status).toBe(400);
    expect(balance(u)).toBe(1000);
    expect(val("SELECT COUNT(*) FROM ads WHERE user_id = ?", u)).toBe(0);
  });
});

describe("画像proxyの広告許可", () => {
  const proxy = (url: string) =>
    proxyImage(new NextRequest("http://localhost/api/proxy/image?url=" + encodeURIComponent(url)));
  test("広告として登録済みのURLだけが任意ホストでも配信される", async () => {
    serve(PNG, "image/png");
    const u = await muse();
    run(
      "INSERT INTO ads (user_id, content, image_url, cost, ends_at) VALUES (?, '広告', ?, 150, datetime('now', '+1 day'))",
      u,
      IMG,
    );
    const ok = await proxy(IMG);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toContain("image/png");
    expect((await proxy("https://8.8.8.8/not-an-ad.png")).status).toBe(403);
  });
  test("従来の許可ドメインは広告でなくても配信される", async () => {
    serve(PNG, "image/png");
    expect((await proxy("https://pbs.twimg.com/media/x.png")).status).toBe(200);
  });
});
