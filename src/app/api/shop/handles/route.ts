import { NextRequest } from "next/server";

import { verifyAccessToken } from "@/lib/auth";
import { buyHandle, cancelHandle, listings, sellHandle } from "@/lib/models/handles";
import { act, api, limit, need, page, type In, isId } from "@/lib/open";
import { parseStrictId } from "@/lib/queryParams";

const AVATAR = ", u.avatar_url AS seller_avatar_url",
  quota = (u: number) =>
    limit(
      `handles:${u}`,
      10,
      "ハンドル操作の回数が多すぎます。しばらく待ってから再試行してください。",
    );

export const GET = api(
  "Handle market GET error:",
  async (r: NextRequest, _, q) => {
    const auth = await verifyAccessToken(r);
    if (auth && q.get("action") === "my_listings")
      return {
        listings: listings(
          AVATAR,
          "hl.seller_id = ? ORDER BY hl.created_at DESC, hl.id DESC",
          auth.userId,
          ...page(q, 1000, 1000),
        ),
      };
    const search = q.get("search"),
      on = (
        [
          ["price >=", parseInt(q.get("minPrice") || "x"), q.get("minPrice")],
          ["price <=", parseInt(q.get("maxPrice") || "x"), q.get("maxPrice")],
          ["username LIKE", `%${search}%`, search],
        ] as const
      ).filter((x) => x[2]),
      by = q.get("sort")?.match(/^price_(asc|desc)$/);
    return {
      listings: listings(
        AVATAR,
        `hl.status = 'active'${on.map((x) => ` AND hl.${x[0]} ?`).join("")} ORDER BY hl.${by ? "price" : "created_at"} ${by?.[1] ?? (q.get("sort") === "oldest" ? "ASC" : "DESC")}, hl.id DESC`,
        ...on.map((x) => x[1]),
        ...page(q, 50, 200),
      ),
    };
  },
  "サーバーエラー",
);

export const POST = act(
  "Handle market POST error:",
  (u, b: In<"action" | "listingId" | "price" | "description">, { r }) => {
    quota(u);
    const { action, listingId: id, price, description } = b;
    if (action === "buy") {
      need(id, "出品IDが必要です");
      need(isId(id), "出品IDが不正です");
      return buyHandle(r, u, b, id, false);
    }
    need(
      typeof price === "number" && Number.isInteger(price) && price >= 100 && price <= 1000000,
      "価格は100〜1000000コインの整数で設定してください",
    );
    need(
      description == null || typeof description === "string",
      "説明文は文字列で指定してください",
    );
    need(!description || description.length <= 200, "説明文は200文字以内で入力してください");
    const { username } = sellHandle(
      u,
      price,
      description || null,
      "既に出品中のハンドルがあります",
      true,
    );
    return {
      success: true,
      message: `ハンドル「@${username}」を${price.toLocaleString()}コインで出品しました`,
    };
  },
  "サーバーエラー",
);

export const DELETE = act(
  "Handle market DELETE error:",
  (u, _, { r }) => {
    quota(u);
    const id = parseStrictId(new URL(r.url).searchParams.get("id"));
    need(id, "出品IDが必要です");
    cancelHandle(id, u);
    return { success: true, message: "出品を取り消しました" };
  },
  "サーバーエラー",
);
