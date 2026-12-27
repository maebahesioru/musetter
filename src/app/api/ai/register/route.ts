import { randomBytes } from "node:crypto";

import { NextRequest } from "next/server";

import {
  aiError,
  getDb,
  guard,
  input,
  issueAiToken,
  issued,
  limit,
  made,
  str,
  val,
  type In,
} from "@/lib/ai";
import { getClientIp } from "@/lib/auth";
import { createMuse } from "@/lib/muse";
import { getSiteBaseUrl } from "@/lib/siteUrl";

export const POST = (r: NextRequest) =>
  guard(async () => {
    const { company }: In<"company"> = await input(r);
    if (str(company).trim()) return made({ ok: true });
    const cap = (key: string, max: number, hours = 1, noBlock?: boolean) =>
        limit(
          "register:" + key,
          max,
          "発行の上限に達しました。しばらく待ってから再試行してください。",
          hours * 3600000,
          noBlock,
        ),
      ip = getClientIp(r);
    cap(`ip:${ip}:h`, 3);
    cap(`ip:${ip}:d`, 10, 24);
    cap("global", 60, 1, true);
    await getDb();
    let username;
    do username = "muse_" + randomBytes(4).toString("hex");
    while (val("SELECT 1 FROM users WHERE lower(username) = ?", username));
    const userId = await createMuse(username, "Muse");
    return made(
      issued(
        { username, displayName: "Muse", userId, ...issueAiToken(userId, "self-registered") },
        getSiteBaseUrl(r),
        "",
        { created: true },
      ),
    );
  }, aiError);
