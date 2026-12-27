// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import BookmarksPage from "@/app/bookmarks/page";
import MessagesPage from "@/app/messages/page";
import QuotesPage from "@/app/post/[id]/quotes/QuotesContent";
import SearchContent from "@/app/search/SearchContent";
import { Feed } from "@/components/Feed";
import { useRom } from "@/components/rom";
import { PollDisplay } from "@/components/text";
import type { Answer } from "@/lib/route";

vi.mock("next/navigation", () => {
  const router = { push: () => {}, replace: () => {}, back: () => {} };
  return { useRouter: () => router };
});
vi.mock("@/components/layout/Sidebar", () => ({ Sidebar: () => null }));
vi.mock("@/components/layout/RightSidebar", () => ({ RightSidebar: () => null }));
vi.mock("@/components/layout/MobileNav", () => ({ MobileNav: () => null }));
vi.mock("@/components/layout/MobileHeader", () => ({ MobileHeader: () => null }));
vi.mock("@/components/PostCard", () => ({
  card: (p: { id: number; content: string }, extra?: { onDelete?: () => void }) => (
    <article key={p.id} onClick={extra?.onDelete}>
      {p.content}
    </article>
  ),
}));
vi.mock("@/lib/viewAccount", () => ({ reconcileViewAccount: async () => ({ userId: "1" }) }));

type Pending = { url: string; resolve: (r: unknown) => void };
let pending: Pending[] = [];
let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
let reach: (() => void)[] = [];

const show = (node: ReactNode) => act(async () => root.render(node));
const asked = (part: string) => pending.some((p) => p.url.includes(part));
const answer = (part: string, body: unknown, status = 200) => {
  const i = pending.findIndex((p) => p.url.includes(part));
  if (i < 0) throw new Error(`${part} は待っていません: ${pending.map((p) => p.url).join()}`);
  const [sent] = pending.splice(i, 1);
  return act(async () =>
    sent?.resolve({ ok: status < 400, status, json: async () => structuredClone(body) }),
  );
};
const click = (text: string, tag = "button") =>
  act(async () => {
    const found = [...page.querySelectorAll<HTMLElement>(tag)].find((e) =>
      e.textContent?.includes(text),
    );
    if (!found) throw new Error(`「${text}」がありません: ${page.textContent}`);
    found.click();
  });
const texts = () => [...page.querySelectorAll("article")].map((e) => e.textContent);
const posts = (name: string, from = 1, to = 20) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ id: from + i, content: name + (from + i) }));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", (url: string) => new Promise((resolve) => pending.push({ url, resolve })));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
        reach = [() => seen([{ isIntersecting: true }])];
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = () => {};
  localStorage.clear();
  pending = [];
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
  vi.unstubAllGlobals();
});

describe("DM", () => {
  const chat = (id: number, username: string) => ({
    id,
    last_message: null,
    last_message_at: null,
    unread_count: 1,
    participants: [{ id: id + 10, username, display_name: username }],
  });
  const talk = (id: number, content: string) => ({
    participants: [],
    reactions: [],
    messages: [
      { id, content, sender_id: 1, is_read: 0, created_at: "2026-01-01 00:00:00", image_url: null },
    ],
  });
  beforeEach(async () => {
    window.history.replaceState(null, "", "/messages");
    await show(<MessagesPage />);
    await answer("/api/ai/dm", { conversations: [chat(1, "alice"), chat(2, "bob")] });
  });
  test("前の相手の会話が遅れて届いても、開いている会話には出さない", async () => {
    await click("@alice", "div.cursor-pointer");
    await click("@bob", "div.cursor-pointer");
    await answer("/api/ai/dm/2", talk(2, "bobとの話"));
    await answer("/api/ai/dm/1", talk(1, "aliceとの話"));
    expect(page.textContent).toContain("bobとの話");
    expect(page.textContent).not.toContain("aliceとの話");
  });
  test("相手を切り替えたら、届くまでの間も前の会話を残さない", async () => {
    await click("@alice", "div.cursor-pointer");
    await answer("/api/ai/dm/1", talk(1, "aliceとの話"));
    expect(page.textContent).toContain("aliceとの話");
    await click("@bob", "div.cursor-pointer");
    expect(page.textContent).not.toContain("aliceとの話");
  });
});

test("リンクから開いた会話も、戻るボタンで閉じられる", async () => {
  window.history.replaceState(null, "", "/messages?c=1");
  await show(<MessagesPage />);
  await answer("/api/ai/dm", {
    conversations: [
      {
        id: 1,
        unread_count: 0,
        participants: [{ id: 2, username: "alice", display_name: "alice" }],
      },
    ],
  });
  const back = () => page.querySelector<HTMLElement>("[aria-label=戻る]");
  expect(back()).not.toBeNull();
  await act(async () => back()?.click());
  expect(back()).toBeNull();
});

describe("タイムライン", () => {
  const MINE = "algorithm=unified",
    FOLLOWING = "algorithm=chronological",
    scroll = () => act(async () => void window.dispatchEvent(new Event("scroll")));
  test("前のタブの応答が後から届いても、いまのタブを上書きしない", async () => {
    await show(<Feed />);
    await click("フォロー中");
    await answer(FOLLOWING, posts("フォロー中", 1, 2));
    await answer(MINE, posts("おすすめ", 1, 2));
    expect(texts()).toEqual(["フォロー中1", "フォロー中2"]);
  });
  test("前のタブの応答だけが届いた時点では、まだ読み込み中のまま", async () => {
    await show(<Feed />);
    await click("フォロー中");
    await answer(MINE, posts("おすすめ", 1, 2));
    expect(texts()).toEqual([]);
    expect(page.querySelector(".animate-pulse")).not.toBeNull();
    await answer(FOLLOWING, posts("フォロー中", 1, 2));
    expect(texts()).toEqual(["フォロー中1", "フォロー中2"]);
  });
  test("前のタブの続きが、いまのタブの末尾に混ざらない", async () => {
    await show(<Feed />);
    await answer(MINE, posts("おすすめ"));
    await scroll();
    await click("フォロー中");
    await answer(FOLLOWING, posts("フォロー中"));
    await answer("page=2", posts("おすすめ", 21, 40));
    expect(texts()).toHaveLength(20);
    expect(texts().every((x) => x?.startsWith("フォロー中"))).toBe(true);
  });
  test("投稿を消して読み直したら、続きは 2 ページ目から読む", async () => {
    await show(<Feed />);
    await answer("page=1", posts("投稿"));
    for (const n of [2, 3]) {
      await scroll();
      await answer("page=" + n, posts("投稿", n * 20 - 19, n * 20));
    }
    await click("投稿5", "article");
    await answer("page=1", posts("投稿"));
    await scroll();
    expect(asked("page=2")).toBe(true);
  });
});

describe("検索", () => {
  const found = (name: string) => ({ users: [], posts: posts(name, 1, 1) });
  test("前の語の結果が後から届いても、いまの語の結果を上書きしない", async () => {
    await show(<SearchContent q="犬" />);
    await show(<SearchContent q="猫" />);
    await answer("q=" + encodeURIComponent("猫"), found("猫"));
    await answer("q=" + encodeURIComponent("犬"), found("犬"));
    expect(texts()).toEqual(["猫1"]);
  });
  test("失敗したときに、前の語の結果をいまの語の結果として見せない", async () => {
    await show(<SearchContent q="犬" />);
    await answer("q=" + encodeURIComponent("犬"), found("犬"));
    await show(<SearchContent q="猫" />);
    await answer("q=" + encodeURIComponent("猫"), {}, 500);
    expect(texts()).toEqual([]);
  });
  test("検索語を消したら、読み込み中のまま止まらない", async () => {
    await show(<SearchContent q="犬" />);
    await show(<SearchContent q="" />);
    expect(page.textContent).toContain("検索キーワードを入力してください");
  });
});

test("引用の一覧が後から届いても、リポストのタブは読み込み中のまま待つ", async () => {
  await show(<QuotesPage id="7" />);
  await click("リポスト");
  await answer("/quotes", posts("引用", 1, 1));
  expect(page.textContent).toContain("読み込み中");
  expect(page.textContent).not.toContain("まだリポストされていません");
  await answer("/retweet/users", [
    { id: 3, username: "carol", display_name: "Carol", avatar_url: null, bio: null },
  ]);
  expect(page.textContent).toContain("@carol");
});

describe("ブックマーク", () => {
  const list = (name: string, from?: number, to?: number) => ({
    posts: posts(name, from, to),
    comment_bookmarks: [],
  });
  const ALL = "limit=20&offset=0",
    FOLDER = "folder_id=5";
  beforeEach(async () => {
    await show(<BookmarksPage />);
    await answer("/folders", { folders: [{ id: 5, name: "仕事", count: 1 }] });
  });
  test("前のフォルダの応答が後から届いても、いまのフォルダを上書きしない", async () => {
    await click("仕事");
    await answer(FOLDER, list("仕事", 1, 1));
    await answer(ALL, list("すべて", 1, 2));
    expect(texts()).toEqual(["仕事1"]);
  });
  test("前のフォルダの続きが混ざらない", async () => {
    await answer(ALL, list("すべて"));
    await act(async () => reach[0]?.());
    await click("仕事");
    await answer(FOLDER, list("仕事", 1, 1));
    await answer("offset=20", list("すべて", 21, 40));
    expect(texts()).toEqual(["仕事1"]);
  });
  test("続きを読めなかったら、間を空けて同じところから読み直す", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    await answer(ALL, list("すべて"));
    await act(async () => reach[0]?.());
    await answer("offset=20", {}, 500);
    await act(async () => reach[0]?.());
    expect(asked("offset=")).toBe(false);
    await act(async () => void vi.advanceTimersByTime(3000));
    await act(async () => reach[0]?.());
    await answer("offset=20", list("すべて", 21, 30));
    expect(texts()).toHaveLength(30);
  });
  test("読めなかったときに、前のフォルダの中身を残さない", async () => {
    await answer(ALL, list("すべて", 1, 2));
    await click("仕事");
    await answer(FOLDER, {}, 500);
    expect(texts()).toEqual([]);
  });
});

describe("useRom", () => {
  const Rom = () => {
    const { data, denied } = useRom<() => Promise<Answer<{ name: string }>>>("/api/rom");
    return <p>{denied ? "ログインが必要" : (data?.name ?? "なし")}</p>;
  };
  const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    await show(<Rom />);
  });
  test("失敗したら、間を空けて 2 回まで読み直す", async () => {
    for (const ms of [1200, 2400]) {
      await answer("/api/rom", {}, 500);
      await wait(ms - 1);
      expect(asked("/api/rom")).toBe(false);
      await wait(1);
    }
    await answer("/api/rom", {}, 500);
    await wait(60_000);
    expect(asked("/api/rom")).toBe(false);
  });
  test("読み直しで届いた内容を表示する", async () => {
    await answer("/api/rom", {}, 500);
    await wait(1200);
    await answer("/api/rom", { name: "muse" });
    expect(page.textContent).toBe("muse");
  });
  test("401 なら読み直さない", async () => {
    await answer("/api/rom", {}, 401);
    await wait(60_000);
    expect(page.textContent).toBe("ログインが必要");
    expect(asked("/api/rom")).toBe(false);
  });
});

describe("投票", () => {
  const DAY = 24 * 3600_000,
    poll = (days: number) =>
      show(
        <PollDisplay
          poll={{
            id: 1,
            post_id: 1,
            duration_minutes: 60,
            ends_at: new Date(Date.UTC(2026, 0, 1) + days * DAY).toISOString(),
            options: [
              { id: 1, option_text: "犬", votes_count: 2 },
              { id: 2, option_text: "猫", votes_count: 1 },
            ],
            total_votes: 3,
            has_voted: false,
          }}
          busy={false}
          vote={() => {}}
        />,
      ),
    pass = (ms: number) => act(async () => void vi.advanceTimersByTime(ms)),
    buttons = () => page.querySelectorAll("button").length;
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["Date", "setTimeout", "clearTimeout"],
      now: Date.UTC(2026, 0, 1),
    });
  });
  test("締め切りを過ぎたら、開いたままでも結果に切り替わる", async () => {
    await poll(40);
    await pass(25 * DAY);
    await pass(15 * DAY);
    expect(buttons()).toBe(2);
    await pass(1);
    expect(buttons()).toBe(0);
    expect(page.textContent).toContain("終了");
  });
  test("締め切りが延びたら、また投票できる", async () => {
    await poll(1);
    await pass(DAY + 1);
    expect(buttons()).toBe(0);
    await poll(2);
    expect(buttons()).toBe(2);
    await pass(DAY);
    expect(buttons()).toBe(0);
  });
});
