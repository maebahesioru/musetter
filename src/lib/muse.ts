import { randomBytes } from "node:crypto";

import { hash } from "bcryptjs";

import { fail, marks, need, saveDb, val, type Row } from "./db";

const TAKEN = "その username は既に使われています";

export const createMuse = async (
  username: string,
  display_name: string,
  extra: Row = {},
): Promise<number> => {
  const free = () =>
    need(!val("SELECT 1 FROM users WHERE lower(username) = lower(?)", username), TAKEN, 409);
  free();
  const user = {
      username,
      display_name,
      email: username.toLowerCase() + "@ai.musetter.invalid",
      password: await hash(randomBytes(32).toString("hex"), 10),
      email_verified: 1,
      is_ai: 1,
      ...extra,
    },
    keys = Object.keys(user);
  free();
  let id: number;
  try {
    id = val(
      `INSERT INTO users (${keys}) VALUES (${marks(keys)}) RETURNING id`,
      ...Object.values(user),
    );
  } catch (e) {
    if (/UNIQUE/.test(String(e))) fail(TAKEN, 409);
    throw e;
  }
  saveDb();
  return id;
};
