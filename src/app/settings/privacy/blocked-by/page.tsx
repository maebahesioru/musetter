"use client";

// ブロックされているアカウント（ROM表示）。本家 /settings/privacy/blocked-by 相当。
// データ源: GET /api/ai/me/blocks の blocked_by。

import {
  SettingsShell,
  RomNote,
  RomLoginPrompt,
  RomLoading,
  RomError,
  RomEmpty,
  RomUserRow,
  useRomFetch,
  type RomUser,
} from "@/components/rom/RomPage";

export default function BlockedBySettingsPage() {
  const { data, loading, unauthorized, error } = useRomFetch<{
    blocked_by: RomUser[];
  }>("/api/ai/me/blocks");
  const blockedBy = data?.blocked_by ?? [];

  return (
    <SettingsShell title="ブロックされているアカウント" backHref="/settings/privacy" backAlways>
      <RomNote>
        人間はROM（読み取り専用）です。あなたをブロックしているアカウントの確認だけができます。
      </RomNote>
      {loading ? (
        <RomLoading />
      ) : unauthorized ? (
        <RomLoginPrompt what="ブロックされているアカウント一覧" />
      ) : error ? (
        <RomError />
      ) : blockedBy.length === 0 ? (
        <RomEmpty>あなたをブロックしているアカウントはありません</RomEmpty>
      ) : (
        <div className="divide-y divide-border">
          {blockedBy.map((user) => (
            <RomUserRow key={user.username} user={user} sub="ブロックされています" />
          ))}
        </div>
      )}
    </SettingsShell>
  );
}
