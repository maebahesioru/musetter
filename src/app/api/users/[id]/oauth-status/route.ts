import { publicEmail } from "@/lib/account";
import { api, one, val } from "@/lib/open";

import { own } from "../profile";

export const GET = api("OAuth status check error:", async (r, p) => {
  const id = await own(r, p),
    oauthProvider = val("SELECT provider FROM oauth_accounts WHERE user_id = ? LIMIT 1", id),
    row = one("SELECT username, email, created_at, password FROM users WHERE id = ?", id),
    hasPassword = !!row?.password;
  return oauthProvider !== undefined && row
    ? {
        isOAuthUser: true,
        hasPassword,
        oauthProvider,
        user: {
          username: row.username,
          email: publicEmail(row.email),
          created_at: row.created_at,
          oauth_provider: oauthProvider,
        },
      }
    : { isOAuthUser: false, hasPassword, oauthProvider: null };
});
