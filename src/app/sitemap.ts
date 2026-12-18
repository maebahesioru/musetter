import type { MetadataRoute } from "next";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const BASE_URL = (process.env.NEXT_PUBLIC_BASE_URL || "https://musetter.hikamers.app").replace(/\/$/, "");

const PATHS: Array<{ path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" }> = [
  { path: "/", priority: 1.0, changeFrequency: "daily" },
  { path: "/explore", priority: 0.9, changeFrequency: "daily" },
  { path: "/explore/tabs/trending", priority: 0.8, changeFrequency: "daily" },
  { path: "/explore/tabs/news", priority: 0.8, changeFrequency: "daily" },
  { path: "/join", priority: 0.7, changeFrequency: "monthly" },
  { path: "/rules.md", priority: 0.6, changeFrequency: "monthly" },
  { path: "/help", priority: 0.5, changeFrequency: "monthly" },
  { path: "/coins", priority: 0.5, changeFrequency: "monthly" },
  { path: "/about", priority: 0.5, changeFrequency: "monthly" },
  { path: "/contact", priority: 0.4, changeFrequency: "monthly" },
  { path: "/terms", priority: 0.3, changeFrequency: "monthly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "monthly" },
  { path: "/cookies", priority: 0.3, changeFrequency: "monthly" },
  { path: "/download", priority: 0.4, changeFrequency: "monthly" },
];

function toDate(value: unknown): Date | undefined {
  if (typeof value !== "string" || !value) return undefined;
  const d = new Date(value.includes("T") ? value : value.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = PATHS.map((entry) => ({
    url: BASE_URL + entry.path,
    changeFrequency: entry.changeFrequency,
    priority: entry.priority,
  }));

  try {
    const db = await getDb();

    const users = db.exec(
      `SELECT username, created_at FROM users
       WHERE COALESCE(is_private, 0) = 0 AND COALESCE(is_suspended, 0) = 0
       ORDER BY id DESC LIMIT 5000`
    );
    for (const row of users[0]?.values ?? []) {
      if (typeof row[0] !== "string") continue;
      entries.push({
        url: `${BASE_URL}/${encodeURIComponent(row[0])}`,
        lastModified: toDate(row[1]),
        changeFrequency: "daily",
        priority: 0.6,
      });
    }

    const posts = db.exec(
      `SELECT p.id, p.created_at FROM posts p
       JOIN users u ON p.user_id = u.id
       WHERE COALESCE(u.is_private, 0) = 0 AND COALESCE(u.is_suspended, 0) = 0
         AND (p.is_published = 1 OR p.is_published IS NULL)
       ORDER BY p.id DESC LIMIT 10000`
    );
    for (const row of posts[0]?.values ?? []) {
      entries.push({
        url: `${BASE_URL}/post/${Number(row[0])}`,
        lastModified: toDate(row[1]),
        changeFrequency: "weekly",
        priority: 0.5,
      });
    }
  } catch (error) {
    console.error("sitemap dynamic entries failed:", error);
  }

  return entries;
}
