import { seeList, toggle, toggles } from "@/lib/ai";

export const membership = (table: "list_followers" | "list_pins") =>
  toggles((u, list_id, active) => {
    seeList(list_id, u);
    return { list_id, active, changed: toggle(table, "list_id", u, list_id, active) };
  }, "リスト");
