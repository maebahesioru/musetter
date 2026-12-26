import { getClientIp } from "@/lib/auth";
import { createDedupeWindow } from "@/lib/cache";
import { api, limit, need, run, saveDbSoon, val } from "@/lib/open";

const seen = createDedupeWindow(86400000, 5000);

export const POST = api(
  "Error tracking ad click:",
  (r, p) => {
    const id = Number(p.id),
      ip = getClientIp(r);
    need(Number.isInteger(id) && id > 0, "Invalid ad ID");
    limit(`adclick:${ip}`, 60, "Too many requests");
    if (
      !val(
        "SELECT 1 FROM ads WHERE id = ? AND status = 'active' AND (ends_at IS NULL OR datetime(ends_at) > datetime('now')) AND (starts_at IS NULL OR datetime(starts_at) <= datetime('now'))",
        id,
      ) ||
      seen(`${id}:${ip}`)
    )
      return { success: true, counted: false };
    run("UPDATE ads SET clicks = clicks + 1 WHERE id = ?", id);
    saveDbSoon();
    return { success: true, counted: true };
  },
  "Failed to track click",
);
