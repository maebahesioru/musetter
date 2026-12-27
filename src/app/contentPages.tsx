import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ComponentType } from "react";

import { getDb, val } from "@/lib/db";

const page = (
  name: string,
  label: string,
  sql: string,
  parse: (raw: string) => string | null,
  // oxlint-disable-next-line typescript/no-explicit-any
  Content: ComponentType<any>,
) =>
  async function Page({ params }: { params: Promise<Record<string, string>> }) {
    const value = parse((await params)[name] ?? "") ?? notFound();
    let exists;
    try {
      await getDb();
      exists = val(sql, value);
    } catch (error) {
      console.error(`${label} existence check failed:`, error);
      exists = true;
    }
    if (!exists) notFound();
    return <Content {...{ [name]: value }} />;
  };
export const idPage = (Content: ComponentType<{ id: string }>, table: string, label: string) =>
  page(
    "id",
    label,
    `SELECT 1 FROM ${table} WHERE id = ? LIMIT 1`,
    (raw) => {
      const n = Number(raw),
        s = String(n);
      return Number.isInteger(n) && n > 0 && raw.trim() === s ? s : null;
    },
    Content,
  );
export const userListPage = (Content: ComponentType<{ username: string }>, label: string) =>
  page(
    "username",
    label,
    "SELECT 1 FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1",
    (raw) => raw,
    Content,
  );

export const metadataOf =
  (
    title: string,
    label: string,
    f: (id: number) => Metadata | undefined | Promise<Metadata | undefined>,
  ) =>
  async ({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> => {
    const id = Number((await params).id),
      none = { title: title + "が見つかりません" };
    if (!Number.isInteger(id) || id <= 0) return none;
    try {
      await getDb();
      return (await f(id)) ?? none;
    } catch (error) {
      console.error(label + " metadata failed:", error);
      return { title };
    }
  };
