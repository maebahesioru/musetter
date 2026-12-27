"use client";

import type { GET as AiMeBlocksRoute } from "@/app/api/ai/me/blocks/route";
import { RomList, RomNote, SettingsShell, useRom, userRow } from "@/components/rom";

export const Restricted = ({
  of,
  title,
  note,
  what,
  empty,
  sub,
}: Record<"title" | "note" | "what" | "empty" | "sub", string> & {
  of: "blocked" | "muted" | "blocked_by";
}) => (
  <SettingsShell title={title} back="/settings/privacy">
    <RomNote>{note}</RomNote>
    {useRom<typeof AiMeBlocksRoute>("/api/ai/me/blocks").gate(what, (all) => (
      <RomList of={all[of]} empty={empty}>
        {(u) => userRow(u, sub)}
      </RomList>
    ))}
  </SettingsShell>
);
