import { NextRequest, NextResponse } from "next/server";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getDb, saveDb } from "@/lib/db";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";
import { getClientIp, verifyAccessToken, requireCSRF , isUserSuspended } from "@/lib/middleware/auth";
import { logAudit } from "@/lib/audit";
import {
  getUserByAccountNumberForAuth,
  getUserByIdForAuth,
  getUserByLoginKeyHash,
  getUserByUsernameForAuth,
} from "@/lib/models/user";
import bcrypt from "bcryptjs";
import { addPepper, isPepperConfigured } from "@/lib/crypto";
import { issueLoginResponse } from "@/lib/loginSession";
import {
  buildLoginKeyFile,
  extractLegacyCredentials,
  generateLoginKey,
  hashLoginKey,
  loginKeyFileName,
  normalizeLoginKey,
} from "@/lib/loginKey";

// 存在しないアカウントでもパスフレーズ照合と同じ bcrypt コストを消費し、
// 応答時間からアカウントの存在を推測されないようにするためのダミーハッシュ。
const DUMMY_PASSWORD_HASH =
  "$2b$12$PLD/cQXtgNI/9dkcJ5IbAO04f.ZZMht3bjGAZ2GoRIOZCNbG9nWPe";

/**
 * ログインキーでのログイン。
 *  POST: ダウンロードした .txt（またはその中身）を { key } / { text } で受け取りログインする。
 *  PUT : 認証済みユーザーがログインキーを再発行する（旧キーは無効になる）。
 */
export async function POST(request: NextRequest) {
  const ipAddress = getClientIp(request);
  const userAgent = request.headers.get("user-agent") || "unknown";

  try {
    const rateLimit = checkRateLimit(`login-key:${ipAddress}`, rateLimitPresets.auth);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "ログイン試行回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const body = await readJsonSafe(request).catch(() => ({} as Record<string, unknown>));
    const raw =
      typeof body.key === "string"
        ? body.key
        : typeof body.text === "string"
          ? body.text
          : "";

    const key = normalizeLoginKey(raw);

    // 新形式のログインキー（SK1-...）が無い場合は、旧形式の控え
    // （アカウント番号＋パスフレーズ）でのログインを試す。
    if (!key) {
      const legacy = extractLegacyCredentials(raw);

      if (!legacy.accountNumber || !legacy.passphrase) {
        await logAudit("USER_LOGIN_FAILED", {
          ipAddress,
          userAgent,
          details: "Login failed: no login key in uploaded file",
        });
        return NextResponse.json(
          {
            error:
              "このファイルにはログイン情報が入っていません。Sikotter でダウンロードした .txt（sikotter-login-key-… / sikotter-account-…）を選んでください。",
          },
          { status: 400 }
        );
      }

      let legacyUser = await getUserByAccountNumberForAuth(legacy.accountNumber);
      if (!legacyUser) {
        legacyUser = await getUserByUsernameForAuth(legacy.accountNumber.replace(/^@/, ""));
      }

      // ユーザーが存在しない場合もダミーハッシュで同じ bcrypt コストを消費する。
      const passphraseOk = await verifyPassphrase(
        legacy.passphrase,
        legacyUser ? legacyUser.password : DUMMY_PASSWORD_HASH
      );

      if (!legacyUser || !passphraseOk) {
        // 認証失敗のみをアカウント単位で数える（signin と同じ扱い）。
        // IP を分散させると IP 単位の制限は回避できるため、アカウント側でも塞ぐ。
        const legacyAccountLimit = checkRateLimit(
          legacyUser
            ? `login-key-uid:${legacyUser.id}`
            : `login-key-id:${legacy.accountNumber.replace(/^@/, "").toLowerCase()}`,
          { windowMs: 15 * 60 * 1000, maxRequests: 10 }
        );
        await logAudit("USER_LOGIN_FAILED", {
          userId: legacyUser?.id,
          ipAddress,
          userAgent,
          details: "Login failed: legacy account file mismatch",
        });
        if (!legacyAccountLimit.allowed) {
          return NextResponse.json(
            { error: "このアカウントへのログイン試行が多すぎます。15分ほど待ってから再試行してください。" },
            { status: 429 }
          );
        }
        return NextResponse.json(
          {
            error:
              "ファイル内のアカウント番号とパスフレーズが一致しません。控えファイルが古い場合は、アカウント番号とパスフレーズを直接入力してログインしてください。",
          },
          { status: 400 }
        );
      }

      // 停止（BAN）されたアカウントはログインさせない
      if (await isUserSuspended(legacyUser.id)) {
        await logAudit("USER_LOGIN_FAILED", {
          userId: legacyUser.id,
          ipAddress,
          userAgent,
          details: "Login blocked: account suspended (legacy)",
        });
        return NextResponse.json(
          { error: "このアカウントは停止されています。管理者にお問い合わせください。" },
          { status: 403 }
        );
      }
      const tfaUser = legacyUser;
    // 2段階認証（TOTP / バックアップコード）
    if (Number((tfaUser as any).totp_enabled) === 1) {
      const code = typeof body.totpCode === "string" ? body.totpCode.trim() : "";
      const { verifySecondFactor } = await import("@/lib/twoFactor");
      if (!code) {
        return NextResponse.json({ error: "2段階認証コードを入力してください", requires2FA: true }, { status: 401 });
      }
      if (!(await verifySecondFactor(tfaUser.id, code))) {
        await logAudit("USER_LOGIN_FAILED", {
          userId: tfaUser.id,
          ipAddress,
          userAgent,
          details: "Login failed: invalid 2FA code (login key)",
        });
        return NextResponse.json({ error: "2段階認証コードが正しくありません", requires2FA: true }, { status: 401 });
      }
    }

      // 2FA 検証に成功してから新しいログインキーを発行する。
      // 失敗時に既存キーを失効させないため、DB 更新はこの位置で行う。
      let issuedKey = "";
      try {
        issuedKey = generateLoginKey();
        const db = await getDb();
        db.run(
          "UPDATE users SET login_key_hash = ?, login_key_issued_at = CURRENT_TIMESTAMP WHERE id = ?",
          [hashLoginKey(issuedKey), legacyUser.id]
        );
        await saveDb();
      } catch (e) {
        issuedKey = "";
        console.error("Failed to issue login key on legacy login:", e);
      }

      return await issueLoginResponse(legacyUser, {
        ipAddress,
        userAgent,
        extra: issuedKey
          ? {
              legacyLogin: true,
              loginKey: issuedKey,
              loginKeyFileName: loginKeyFileName(legacyUser.username),
              loginKeyFile: buildLoginKeyFile({
                accountNumber: legacyUser.account_number ?? "",
                username: legacyUser.username,
                key: issuedKey,
              }),
            }
          : { legacyLogin: true },
      });
    }

    const user = await getUserByLoginKeyHash(hashLoginKey(key));
    if (!user) {
      await logAudit("USER_LOGIN_FAILED", {
        ipAddress,
        userAgent,
        details: "Login failed: unknown login key",
      });
      return NextResponse.json(
        {
          error:
            "このログインキーは使えません（未発行か、有効期限切れ、または再発行で無効になっています）。アカウント番号とパスフレーズでログインしてから 設定 → セキュリティ で発行し直してください。",
        },
        { status: 400 }
      );
    }

    // 停止（BAN）されたアカウントはログインさせない
    if (await isUserSuspended(user.id)) {
      await logAudit("USER_LOGIN_FAILED", {
        userId: user.id,
        ipAddress,
        userAgent,
        details: "Login blocked: account suspended (login key)",
      });
      return NextResponse.json(
        { error: "このアカウントは停止されています。管理者にお問い合わせください。" },
        { status: 403 }
      );
    }
    const tfaUser = user;
    // 2段階認証（TOTP / バックアップコード）
    if (Number((tfaUser as any).totp_enabled) === 1) {
      const code = typeof body.totpCode === "string" ? body.totpCode.trim() : "";
      const { verifySecondFactor } = await import("@/lib/twoFactor");
      if (!code) {
        return NextResponse.json({ error: "2段階認証コードを入力してください", requires2FA: true }, { status: 401 });
      }
      if (!(await verifySecondFactor(tfaUser.id, code))) {
        await logAudit("USER_LOGIN_FAILED", {
          userId: tfaUser.id,
          ipAddress,
          userAgent,
          details: "Login failed: invalid 2FA code (login key)",
        });
        return NextResponse.json({ error: "2段階認証コードが正しくありません", requires2FA: true }, { status: 401 });
      }
    }

    return await issueLoginResponse(user, { ipAddress, userAgent });
  } catch (error: unknown) {
    if (process.env.NODE_ENV === "production") {
      console.error("Login key signin error occurred");
    } else {
      console.error("Login key signin error:", error);
    }
    return NextResponse.json({ error: "認証処理中にエラーが発生しました" }, { status: 500 });
  }
}

/**
 * パスフレーズの照合（Pepper あり→なしの順、/api/auth/signin と同じ規則）。
 */
async function verifyPassphrase(passphrase: string, hash: string): Promise<boolean> {
  if (!hash) return false;
  if (isPepperConfigured()) {
    if (await bcrypt.compare(addPepper(passphrase), hash)) return true;
  }
  return bcrypt.compare(passphrase, hash);
}

export async function PUT(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const issueLimit = checkRateLimit("login-key-issue:" + authUser.userId, {
      windowMs: 60 * 60 * 1000,
      maxRequests: 5,
    });
    if (!issueLimit.allowed) {
      return NextResponse.json(
        { error: "試行回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    // ログインキーは 365 日有効のフルクレデンシャルなので、発行にはステップアップ認証を要求する。
    // accessToken は localStorage に保存されており XSS で窃取され得るため、セッションだけで
    // 恒久的な資格情報を増やせてはいけない（2FA 無効化と同じ強度に揃える）。
    const body = await readJsonSafe(request);
    const issueUser = await getUserByIdForAuth(authUser.userId);
    if (!issueUser) {
      return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
    }
    if (issueUser.password) {
      const password = typeof body.password === "string" ? body.password : "";
      if (!password) {
        return NextResponse.json(
          { error: "ログインキーの発行には現在のパスフレーズが必要です", requiresPassword: true },
          { status: 400 }
        );
      }
      if (!(await verifyPassphrase(password, issueUser.password))) {
        return NextResponse.json(
          { error: "パスフレーズが正しくありません", requiresPassword: true },
          { status: 400 }
        );
      }
    }

    const db = await getDb();
    const result = db.exec("SELECT id, username, account_number FROM users WHERE id = ?", [
      authUser.userId,
    ]);
    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
    }
    const row = result[0].values[0];
    const username = String(row[1] ?? "");
    const accountNumber = row[2] ? String(row[2]) : "";

    const key = generateLoginKey();
    db.run("UPDATE users SET login_key_hash = ?, login_key_issued_at = CURRENT_TIMESTAMP WHERE id = ?", [
      hashLoginKey(key),
      authUser.userId,
    ]);
    await saveDb();

    await logAudit("USER_LOGIN", {
      userId: authUser.userId,
      details: "Login key reissued",
    });

    return NextResponse.json({
      data: {
        key,
        fileName: loginKeyFileName(username),
        file: buildLoginKeyFile({ accountNumber, username, key }),
      },
    });
  } catch (error: unknown) {
    console.error("Login key issue error:", error);
    return NextResponse.json(
      { error: "ログインキーの発行中にエラーが発生しました" },
      { status: 500 }
    );
  }
}
