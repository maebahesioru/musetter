import { getClientIp } from "@/lib/auth";
import { createDedupeWindow } from "@/lib/cache";
import { incrementViewsBatch } from "@/lib/models/post";
import { api, input, limit, need } from "@/lib/open";
import { getViewerId } from "@/lib/privacy";

const seen = createDedupeWindow(21600000, 20000);

export const POST = api("Increment views error:", async (r) => {
  const { postIds } = await input(r),
    ip = getClientIp(r);
  need(Array.isArray(postIds) && postIds.length, "postIds array is required");
  need(postIds.length <= 100, "postIds は 100 件までです");
  const ids: number[] = postIds.filter((v) => Number.isInteger(v) && v > 0);
  need(ids.length, "postIds must be positive integers");
  limit(`postviews:${ip}`, 120, "Too many requests");
  const v = await getViewerId(r);
  return {
    success: true,
    counted: incrementViewsBatch(
      ids.filter((id) => !seen(`${v === null ? "ip" + ip : "u" + v}:${id}`)),
      v,
    ),
  };
});
