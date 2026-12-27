import { one } from "@/lib/ai";

export const verification = (u: number) => {
  try {
    return one(
      "SELECT verification_type, verified_at, expires_at FROM user_verifications WHERE user_id = ? ORDER BY verified_at DESC LIMIT 1",
      u,
    );
  } catch {
    return undefined;
  }
};
