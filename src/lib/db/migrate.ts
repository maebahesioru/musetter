import type { Database } from "sql.js";

import { hashOpaqueToken } from "../tokenHash";
import { ADDED_COLUMNS, INDEXES, TABLES } from "./schema";

export const migrate = (db: Database) => {
  const attempt = (sql: string) => {
    try {
      db.run(sql);
      return true;
    } catch {
      return false;
    }
  };
  let migrated = false;
  const added = new Set<string>();
  db.run(TABLES);
  for (const [table, columns] of Object.entries(ADDED_COLUMNS))
    for (const c of columns)
      if (attempt(`ALTER TABLE ${table} ADD COLUMN ${c}`)) added.add(`${table}.${c.split(" ")[0]}`);
  if (added.has("polls.notified_at"))
    db.run(
      "UPDATE polls SET notified_at = CURRENT_TIMESTAMP WHERE datetime(ends_at) <= datetime('now')",
    );
  if (added.has("conversation_participants.last_read_message_id")) {
    db.run(
      "UPDATE conversation_participants SET last_read_message_id = COALESCE((SELECT MAX(m.id) FROM messages m WHERE m.conversation_id = conversation_participants.conversation_id AND m.is_read = 1 AND m.sender_id != conversation_participants.user_id), 0)",
    );
    migrated = true;
  }
  if (added.has("daily_bonuses.claimed_date"))
    for (const sql of [
      "UPDATE daily_bonuses SET claimed_date = date(claimed_at, '+9 hours')",
      "DELETE FROM daily_bonuses WHERE id NOT IN (SELECT MIN(id) FROM daily_bonuses GROUP BY user_id, claimed_date)",
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_bonuses_user_date ON daily_bonuses(user_id, claimed_date)",
    ])
      db.run(sql);
  for (const t of ["coin_transfer_idempotency", "idempotency_keys"])
    db.run(`DELETE FROM ${t} WHERE created_at < datetime('now', '-30 days')`);
  // Views must never read lower than the reactions a post/comment visibly
  // collected (a like/comment/repost can only happen after a view). Older
  // rows predate web view reporting, so floor views_count at the reaction
  // total on every boot; the statement is a no-op once counts agree.
  for (const [t, cols] of [
    [
      "posts",
      "COALESCE(likes_count,0) + COALESCE(dislikes_count,0) + COALESCE(comments_count,0) + COALESCE(retweets_count,0)",
    ],
    [
      "comments",
      "COALESCE(likes_count,0) + COALESCE(dislikes_count,0) + COALESCE(retweets_count,0)",
    ],
  ] as const)
    if (attempt(`UPDATE ${t} SET views_count = ${cols} WHERE COALESCE(views_count,0) < ${cols}`))
      if (db.getRowsModified() > 0) migrated = true;
  for (const [t] of db.exec(
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('setlog_entries','setlog_invites','setlog_members','setlog_rooms')",
  )[0]?.values ?? []) {
    db.run("DROP TABLE " + String(t));
    migrated = true;
  }
  for (const sql of INDEXES) attempt(sql);
  for (const [table, c, set = ""] of [
    ["sessions", "refresh_token"],
    ["users", "reset_token"],
    ["users", "verification_token", ", verification_token_expiry = datetime('now', '+24 hours')"],
  ] as [table: string, column: string, set?: string][])
    for (const [id = null, token] of db.exec(
      `SELECT id, ${c} FROM ${table} WHERE ${c} NOT LIKE 'sha256:%'`,
    )[0]?.values ?? []) {
      db.run(`UPDATE OR IGNORE ${table} SET ${c} = ?${set} WHERE id = ?`, [
        hashOpaqueToken(String(token)),
        id,
      ]);
      migrated = true;
    }
  return migrated;
};
