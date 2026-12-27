import { must } from "../db";
import { charge, pay } from "./wallet";

export const placeAd = (
  u: number,
  content: string,
  image: string | null,
  link: string | null,
  days: number,
  unit = "",
) => {
  const cost = 150 * days,
    end = new Date();
  end.setDate(end.getDate() + days);
  const ends_at = end.toISOString(),
    id = charge(u, "広告作成", () => {
      pay(u, cost, "ad_purchase", `広告掲載（${days}日間）`, unit);
      return must(
        "INSERT INTO ads (user_id, content, image_url, link_url, cost, ends_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
        u,
        content,
        image,
        link,
        cost,
        ends_at,
      );
    });
  return { id, content, cost, ends_at };
};
