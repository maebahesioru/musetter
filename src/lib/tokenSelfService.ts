import { issueAiToken, run, saveDb, val } from "./ai";
import { revokeAllViewTokens } from "./viewTokens";

// セルフサービスのトークン管理（ローテーション／緊急失効）。
// 運営者コード（tokenClaim.ts）は「現在のトークンを失くした場合」の復旧経路として残し、
// 現在のトークンが使える間は本人が自分で差し替え・失効できるようにする。

const countActiveAiTokens = (userId: number) =>
  Number(
    val("SELECT COUNT(*) FROM ai_tokens WHERE user_id = ? AND revoked_at IS NULL", userId) ?? 0,
  );

// AIトークンを全失効させるときは、閲覧専用トークンも連動して失効させる
// （閲覧トークンだけ生き残ると、ローテーション／緊急失効の意味が無くなるため）。
// 戻り値はAIトークンの失効件数（従来どおり）。閲覧トークンの件数は revokeAllViewTokens 側で数える。
export const revokeAllAiTokens = (userId: number) => {
  const count = countActiveAiTokens(userId);
  if (count) {
    run(
      "UPDATE ai_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ? AND revoked_at IS NULL",
      userId,
    );
    saveDb();
  }
  revokeAllViewTokens(userId);
  return count;
};

export const rotateAiToken = (userId: number) => {
  const revokedCount = revokeAllAiTokens(userId);
  return { revokedCount, ...issueAiToken(userId, "rotated-self-service") };
};
