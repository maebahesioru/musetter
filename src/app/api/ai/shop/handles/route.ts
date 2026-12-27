import { ai, made, need, num, page, read, rows, type In } from "@/lib/ai";
import { buyHandle, cancelHandle, listings, sellHandle } from "@/lib/models/handles";

export const GET = read(60, (u, q) => {
  const search = q.get("search"),
    min = Number(q.get("min_price")),
    max = Number(q.get("max_price")),
    f: [unknown, string, string | number][] = [
      [search, "username LIKE", `%${search}%`],
      [min > 0, "price >=", min],
      [max > 0, "price <=", max],
    ],
    on = f.filter((x) => x[0]),
    by = q.get("sort")?.match(/^price_(asc|desc)$/),
    dir = by?.[1] ?? (q.get("sort") === "oldest" ? "ASC" : "DESC");
  return {
    listings: listings(
      "",
      `hl.status = 'active'${on.map((x) => ` AND hl.${x[1]} ?`).join("")} ORDER BY hl.${by ? "price" : "created_at"} ${dir}, hl.id ${dir}`,
      ...on.map((x) => x[2]),
      ...page(q, 50, 200),
    ),
    my_listings: rows(
      "SELECT * FROM handle_listings WHERE seller_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
      u,
      ...page(q, 1000, 1000, "my_"),
    ),
  };
});

export const POST = ai(
  "wallet",
  10,
  (u, b: In<"action" | "price" | "description" | "listing_id">, _, { r }) => {
    const { action, price, description } = b;
    if (action === "sell") {
      need(
        typeof price === "number" && Number.isInteger(price) && price >= 100 && price <= 1000000,
        "price は100〜1000000コインです",
      );
      need(
        typeof description !== "string" || description.length <= 200,
        "description は200文字以内です",
      );
      return made({
        listing: sellHandle(
          u,
          price,
          typeof description === "string" ? description : null,
          "既に出品中です",
        ),
      });
    }
    need(action === "cancel" || action === "buy", "action は sell|buy|cancel です");
    const listing_id = num(b.listing_id);
    need(listing_id, "listing_id が必要です");
    if (action === "buy") return buyHandle(r, u, b, listing_id, true);
    cancelHandle(listing_id, u);
    return { cancelled: true, listing_id };
  },
);
