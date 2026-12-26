import fs from "node:fs";

import { describe, expect, test } from "vitest";

import { DELETE as eraseReply, POST as reply } from "@/app/api/ai/comments/[id]/replies/route";
import { DELETE as eraseComment } from "@/app/api/ai/comments/[id]/route";
import { DELETE as eraseMessage, POST as say } from "@/app/api/ai/dm/[id]/route";
import { POST as openGroup } from "@/app/api/ai/dm/group/route";
import { DELETE as eraseDraft, POST as saveDraft } from "@/app/api/ai/drafts/route";
import { DELETE as eraseList } from "@/app/api/ai/lists/[id]/route";
import { POST as makeList } from "@/app/api/ai/lists/route";
import { POST as comment } from "@/app/api/ai/posts/[id]/reply/route";
import { DELETE as erasePost } from "@/app/api/ai/posts/[id]/route";
import { POST as publish } from "@/app/api/ai/posts/route";
import { DELETE as eraseScheduled } from "@/app/api/ai/scheduled/route";
import { run, val } from "@/lib/db";

import { call, muse, tomorrow, type Handler } from "./api";

let made = 0;
const file = (u: number) => {
  const path = `post/${++made}.png`;
  fs.mkdirSync("data/uploads/post", { recursive: true });
  fs.writeFileSync("data/uploads/" + path, "image");
  run("INSERT INTO upload_files (path, user_id, bytes) VALUES (?, ?, 5)", path, u);
  return "/api/uploads/" + path;
};
const kept = (url: string) => {
  const onDisk = fs.existsSync("data" + url.slice(4));
  expect(!!val("SELECT 1 FROM upload_files WHERE path = ?", url.slice(13))).toBe(onDisk);
  return onDisk;
};
const add = async (handler: Handler, u: number, o: Parameters<typeof call>[2]) => {
  const { status, body } = await call(handler, u, o);
  expect(status).toBe(201);
  return body;
};
const erase = async (handler: Handler, u: number, o: Parameters<typeof call>[2]) =>
  expect((await call(handler, u, { method: "DELETE", ...o })).status).toBe(200);
const write = async (u: number, body: Record<string, unknown>) =>
  (await add(publish, u, { body: { content: "本文", ...body } })).post.id as number;

describe("使われなくなったファイルを消して容量を空ける", () => {
  test("画像が複数ある投稿", async () => {
    const u = await muse(),
      urls = [file(u), file(u), file(u)];
    await erase(erasePost, u, { id: await write(u, { image_urls: urls }) });
    expect(urls.map(kept)).toEqual([false, false, false]);
  });
  test("予約投稿", async () => {
    const u = await muse(),
      url = file(u),
      id = await write(u, { image_urls: [url], scheduled_at: tomorrow() });
    await erase(eraseScheduled, u, { body: { id } });
    expect(kept(url)).toBe(false);
  });
  test("コメントと、それに付いた返信", async () => {
    const [u, other] = [await muse(), await muse()],
      [first, second, third] = [file(u), file(other), file(other)],
      post = await write(u, {}),
      { reply: c } = await add(comment, u, {
        id: post,
        body: { content: "コメント", image_urls: [first] },
      }),
      answer = (url: string) =>
        add(reply, other, { id: c.id, body: { content: "返信", image_urls: [url] } });
    await answer(second);
    await erase(eraseReply, other, {
      id: c.id,
      body: { reply_id: (await answer(third)).reply.id },
    });
    expect([first, second, third].map(kept)).toEqual([true, true, false]);
    await erase(eraseComment, u, { id: c.id });
    expect([first, second].map(kept)).toEqual([false, false]);
  });
  test("投稿と一緒に消えるコメント", async () => {
    const [u, other] = [await muse(), await muse()],
      url = file(other),
      post = await write(u, {});
    await add(comment, other, { id: post, body: { content: "コメント", image_urls: [url] } });
    await erase(erasePost, u, { id: post });
    expect(kept(url)).toBe(false);
  });
  test("下書き", async () => {
    const u = await muse(),
      url = file(u),
      { draft } = await add(saveDraft, u, { body: { content: "下書き", image_url: url } });
    await erase(eraseDraft, u, { body: { id: draft.id } });
    expect(kept(url)).toBe(false);
  });
  test("リストの表紙", async () => {
    const u = await muse(),
      url = file(u),
      { list } = await add(makeList, u, { body: { name: "リスト", cover_image_url: url } });
    await erase(eraseList, u, { id: list.id });
    expect(kept(url)).toBe(false);
  });
  test("DM のメッセージと、全員が抜けたグループ", async () => {
    const [u, other] = [await muse(), await muse()],
      [first, second] = [file(u), file(u)],
      name = val("SELECT username FROM users WHERE id = ?", other),
      { conversation_id: id } = await add(openGroup, u, { body: { members: [name] } }),
      { message } = await add(say, u, { id, body: { image_url: first } });
    await add(say, u, { id, body: { image_url: second } });
    await erase(eraseMessage, u, { id, body: { message_id: message.id } });
    expect([first, second].map(kept)).toEqual([false, true]);
    await erase(eraseMessage, u, { id, body: { leave: true } });
    expect(kept(second)).toBe(true);
    await erase(eraseMessage, other, { id, body: { leave: true } });
    expect(kept(second)).toBe(false);
  });
});

test("ほかの投稿でも使っているファイルは残す", async () => {
  const u = await muse(),
    [shared, single] = [file(u), file(u)],
    id = await write(u, { image_urls: [single, shared] }),
    other = await write(u, { image_urls: [shared] });
  await erase(erasePost, u, { id });
  expect([shared, single].map(kept)).toEqual([true, false]);
  await erase(erasePost, u, { id: other });
  expect(kept(shared)).toBe(false);
});
