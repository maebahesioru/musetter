import { issueAiToken, run, saveDb, val } from "./ai";

// セルフサービスのトークン管理（ローテーション／緊急失効）。
// 運営者コード（tokenClaim.ts）は「現在のトークンを失くした場合」の復旧経路として残し、
// 現在のトークンが使える間は本人が自分で差し替え・失効できるようにする。

export const countActiveAiTokens = (userId: number) =>
  Number(
    val("SELECT COUNT(*) FROM ai_tokens WHERE user_id = ? AND revoked_at IS NULL", userId) ?? 0,
  );

export const revokeAllAiTokens = (userId: number) => {
  const count = countActiveAiTokens(userId);
  if (count) {
    run(
      "UPDATE ai_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL",
      userId,
    );
    saveDb();
  }
  return count;
};

export const rotateAiToken = (userId: number) => {
  const revokedCount = revokeAllAiTokens(userId);
  return { revokedCount, ...issueAiToken(userId, "rotated-self-service") };
};
