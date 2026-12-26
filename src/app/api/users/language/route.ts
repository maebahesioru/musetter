import type { NextRequest } from "next/server";

import { verifyAccessToken } from "@/lib/auth";
import { isLocale } from "@/lib/i18n";
import { api, csrf, input, need, run, saveDb, val } from "@/lib/open";
import { resolveViewSession } from "@/lib/viewSession";

const authorize = async (r: NextRequest, claimed: unknown) => {
  const id = Number(claimed);
  need(
    Number.isFinite(id) &&
      ((await verifyAccessToken(r))?.userId === id || resolveViewSession(r)?.userId === id),
    "認証が必要です",
    401,
  );
  return id;
};

export const GET = api(
  "Get language error:",
  async (r, _, q) => {
    const language = val(
      "SELECT language FROM users WHERE id = ?",
      await authorize(r, q.get("userId")),
    );
    return { language: isLocale(language) ? language : null };
  },
  "Failed to get language",
);

export const PUT = api(
  "Update language error:",
  async (r) => {
    const { userId, language } = await input(r),
      origin = r.headers.get("origin"),
      host = r.headers.get("host");
    need(isLocale(language), "language が不正です");
    if ((await verifyAccessToken(r))?.userId === Number(userId)) csrf(r);
    else
      need(
        r.headers.get("sec-fetch-site") === "same-origin" ||
          (origin && host && new URL(origin).host === host),
        "不正なリクエストです",
        403,
      );
    run("UPDATE users SET language = ? WHERE id = ?", language, await authorize(r, userId));
    saveDb();
    return { language };
  },
  "Failed to update language",
);
