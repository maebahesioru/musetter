import { describe, expect, test, vi } from "vitest";

import { createDedupeWindow } from "@/lib/cache";
import { sanitizeContent } from "@/lib/sanitize";
import { formatCount } from "@/lib/utils/format";

describe("sanitizeContent", () => {
  test.each([
    ["java\u200bscript:alert(1)", "alert(1)"],
    ["javajavascript:script:alert(1)", "alert(1)"],
    ["java<b>script:alert(1)", "alert(1)"],
    ["oonx='a'nclick='alert(1)'z", "z"],
    ["dadata:x;ta:text/html;z", "z"],
  ])("取り除いた跡から危険な文字列ができない: %j", (dirty, clean) => {
    expect(sanitizeContent(dirty)).toBe(clean);
  });
  test("何重にも入れ子にした文字列は受け付けない", () => {
    const layers = 1000;
    expect(sanitizeContent("java".repeat(layers) + "script:".repeat(layers))).toBe("");
  });
  test.each([
    ["  こんにちは #musetter @alice  ", "こんにちは #musetter @alice"],
    ["1 < 2 ですが 3 > 2 でもあります", "1  2 でもあります"],
    ["<b>太字</b>の<i>つもり</i>", "太字のつもり"],
    ["改行\nと\tタブは残す", "改行\nと\tタブは残す"],
    ["data:image/png;base64,AAAA", "data:image/png;base64,AAAA"],
    ["👨‍👩‍👧‍👦 家族", "👨‍👩‍👧‍👦 家族"],
    ["on = 'x' と書いただけ", "on = 'x' と書いただけ"],
  ])("ふつうの文章からは、タグの形をした部分と前後の空白だけを取り除く: %j", (given, kept) => {
    expect(sanitizeContent(given)).toBe(kept);
  });
  test.each(["<", "on", "data:", "onx='", "java"])("%j を 1MB 並べても止まらない", (piece) => {
    const text = piece.repeat(Math.floor(2 ** 20 / piece.length)),
      started = performance.now();
    sanitizeContent(text);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

test("formatCount は 100 万の手前を 1000.0K にしない", () => {
  expect([0, 999, 1000, 999_949, 999_950, 999_999, 1_000_000].map(formatCount)).toEqual([
    "",
    "999",
    "1.0K",
    "999.9K",
    "1.0M",
    "1.0M",
    "1.0M",
  ]);
});

test("重複を防ぐ記録は、あふれたときに古い順から忘れる", () => {
  vi.useFakeTimers({ toFake: ["Date"], now: 0 });
  const seen = createDedupeWindow(1000, 3),
    visit = (at: number, key: string) => {
      vi.setSystemTime(at);
      return seen(key);
    };
  expect(visit(0, "a")).toBe(false);
  expect(visit(600, "b")).toBe(false);
  expect(visit(1000, "a")).toBe(false);
  expect(visit(1100, "c")).toBe(false);
  expect(visit(1200, "d")).toBe(false);
  expect([visit(1300, "a"), visit(1300, "c"), visit(1300, "d")]).toEqual([true, true, true]);
  expect(visit(1300, "b")).toBe(false);
});
