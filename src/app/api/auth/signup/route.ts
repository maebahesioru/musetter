import { NextRequest, NextResponse } from 'next/server';
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import bcrypt from 'bcryptjs';
import { createUser, publicEmail } from '@/lib/models/user';
import crypto from 'crypto';
import { sendVerificationEmail, isMailConfigured } from '@/lib/email';
import { isValidUsername, isValidEmail, isValidDisplayName } from '@/lib/sanitize';
import { isReservedPath } from '@/lib/reservedRoutes';
import { checkRateLimit } from '@/lib/rateLimit';
import { generateAccountNumber, syntheticEmailFor } from '@/lib/accountNumber';
import { generateCSRFToken } from '@/lib/jwt';
import { issueSessionTokens } from '@/lib/tokenIssue';
import { getClientIp } from '@/lib/middleware/auth';

export async function POST(request: NextRequest) {
  try {
    // レート制限（1時間に5回まで、IPベース）
    const clientIp = getClientIp(request);
    const rateLimit = checkRateLimit(`signup:${clientIp}`, { windowMs: 60 * 60 * 1000, maxRequests: 5 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "登録試行回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const body = await readJsonSafe(request);
    const { username, displayName, birthDate, inviteCode } = body;

    if (typeof username !== "string" || typeof displayName !== "string") {
      return NextResponse.json({ error: '必須項目が入力されていません' }, { status: 400 });
    }
    if (birthDate !== undefined && birthDate !== null && typeof birthDate !== "string") {
      return NextResponse.json({ error: '生年月日の形式が正しくありません' }, { status: 400 });
    }
    if (inviteCode !== undefined && inviteCode !== null && typeof inviteCode !== "string") {
      return NextResponse.json({ error: '招待コードの形式が正しくありません' }, { status: 400 });
    }

    // パスフレーズは任意。未指定ならサーバー側で自動発行する（取引所型の「自動発行（推奨）」）。
    // 生成値はこのレスポンスで一度だけ返し、DB にはハッシュのみ保存する。
    let password: string = typeof body.password === "string" ? body.password : "";
    let generatedPassphrase: string | null = null;
    if (!password) {
      const { generatePassphrase } = await import('@/lib/passphrase');
      generatedPassphrase = generatePassphrase();
      password = generatedPassphrase;
    }
    // メールアドレスは任意。未指定ならアカウント番号方式で登録する。
    const email: string | undefined =
      typeof body.email === "string" && body.email.trim() ? body.email.trim() : undefined;

    // バリデーション（メールアドレス・生年月日・パスフレーズは任意）
    if (!username || !displayName) {
      return NextResponse.json(
        { error: '必須項目が入力されていません' },
        { status: 400 }
      );
    }

    // ユーザー名の検証
    if (!isValidUsername(username)) {
      return NextResponse.json(
        { error: 'ユーザー名は1〜20文字の英数字とアンダースコアのみ使用できます' },
        { status: 400 }
      );
    }

    // 固定ルート名（/trends, /settings など）はプロフィールURLとして到達できないので拒否
    if (isReservedPath(username)) {
      return NextResponse.json(
        { error: 'このユーザー名は使用できません' },
        { status: 400 }
      );
    }

    // メールアドレスの検証（指定された場合のみ）
    if (email && !isValidEmail(email)) {
      return NextResponse.json(
        { error: '有効なメールアドレスを入力してください' },
        { status: 400 }
      );
    }

    // 表示名の検証
    if (!isValidDisplayName(displayName)) {
      return NextResponse.json(
        { error: '表示名は1〜50文字で入力してください' },
        { status: 400 }
      );
    }

    // パスワードの検証（ユーザーが自分で決めた場合のみ。自動発行値は 80bit 乱数なので対象外）
    if (!generatedPassphrase) {
      const { validatePasswordRequirements } = await import('@/lib/passwordStrength');
      const passwordValidation = validatePasswordRequirements(password);
      if (!passwordValidation.valid) {
        return NextResponse.json(
          { error: passwordValidation.errors[0] },
          { status: 400 }
        );
      }
    }

    // パスワードをハッシュ化（Pepper付き）
    const { addPepper, isPepperConfigured } = await import('@/lib/crypto');
    const passwordToHash = isPepperConfigured() ? addPepper(password) : password;
    const hashedPassword = await bcrypt.hash(passwordToHash, 12); // コストを12に増加

    // アカウント番号（取引所型の識別子）を全ユーザーに発行する
    const accountNumber = generateAccountNumber();

    // メールが無い場合は内部アドレスを割り当て、確認を不要にする
    const emailToRegister = email || syntheticEmailFor(accountNumber);
    const requiresVerification = Boolean(email);

    // メール確認トークン（メール登録時のみ意味を持つ）
    const verificationToken = requiresVerification
      ? crypto.randomBytes(32).toString('hex')
      : null;

    // ユーザーを作成
    const user = await createUser(
      username,
      displayName,
      emailToRegister,
      hashedPassword,
      undefined,
      undefined,
      verificationToken || undefined,
      birthDate,
      accountNumber
    );

    // ログインキーを発行する（このファイルをアップロードするだけでログインできる）。
    // 生のキーはこのレスポンスで一度だけ返し、DB にはハッシュのみ保存する。
    const { generateLoginKey, hashLoginKey } = await import('@/lib/loginKey');
    const loginKey = generateLoginKey();
    {
      const { getDb: getDbForKey, saveDb: saveDbForKey } = await import('@/lib/db');
      const dbForKey = await getDbForKey();
      dbForKey.run('UPDATE users SET login_key_hash = ?, login_key_issued_at = CURRENT_TIMESTAMP WHERE id = ?', [hashLoginKey(loginKey), user.id]);
      await saveDbForKey();
    }

    // メール未登録（内部アドレス）では email_verified=0 のままにする。
    // 確認メールを受け取れる宛先が存在しないため自動で確認済みにすると、
    // 送金・ベット等のメール確認ゲートも招待ボーナス即時付与も無効化される。
    // 実メールを後付けして確認すれば（/api/users/[id]/email）その時点で 1 になる。

    // 確認URLを生成（環境変数のベースURLを優先）
    const baseUrl = getSiteBaseUrl(request);
    const verificationUrl = verificationToken
      ? `${baseUrl}/api/auth/verify?token=${verificationToken}`
      : null;

    if (verificationUrl && process.env.NODE_ENV !== 'production') {
      // 本番ではトークンをログに残さない（ログ閲覧者によるアカウント奪取を防ぐ）
    }

    // メール送信（メール登録時のみ）
    if (verificationUrl && isMailConfigured()) {
      const emailResult = await sendVerificationEmail(emailToRegister, verificationUrl, username);
      
      if (!emailResult.success) {
        console.error('Failed to send verification email:', emailResult.error);
        // メール送信失敗してもアカウントは作成済みなので、警告を返す。
        // 確認メールが届かない状態で締め出さないよう、そのままログイン状態にする。
        const { accessToken: failToken, refreshToken: failRefresh } = await issueSessionTokens(user.id, user.username, undefined, getClientIp(request), request.headers.get('user-agent') || 'unknown');
        const failCsrf = generateCSRFToken();
        const failResponse = NextResponse.json({
          data: {
            user: {
              id: user.id,
              email: publicEmail(user),
              username: user.username,
              display_name: user.display_name,
              email_verified: 0,
            },
            accessToken: failToken,
            accountNumber,
            initialPassphrase: generatedPassphrase,
            loginKey,
          },
          message: generatedPassphrase
            ? '登録が完了しました。ただし確認メールを送信できませんでした。パスフレーズは自動発行されました。この画面を閉じると再表示できません。'
            : '登録が完了しました。ただし確認メールを送信できませんでした。アカウント番号は必ず控えてください。',
          warning: 'email_send_failed',
        });
        failResponse.cookies.set('refreshToken', failRefresh, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          maxAge: 7 * 24 * 60 * 60,
          path: '/',
        });
        failResponse.cookies.set('csrfToken', failCsrf, {
          httpOnly: false,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          maxAge: 7 * 24 * 60 * 60,
          path: '/',
        });
        return failResponse;
      }
      
      console.log('Verification email sent successfully');
    } else if (verificationUrl) {
      // メールアドレスは登録されているが、送信手段が未設定の場合だけ警告する。
      console.warn('Verification email not sent: mail transport is not configured');
    }

    // 招待コードがある場合は処理
    let inviteBonus = false;
    if (inviteCode) {
      try {
        // サーバ内部で直接適用する（外向きHTTPを叩かない＝Basic認証やレート制限の影響を受けない）
        const { applyInviteBonus } = await import('@/lib/models/invite');
        const inviteResult = await applyInviteBonus(inviteCode, user.id);
        if (inviteResult.success) {
          inviteBonus = true;
          console.log('Invite bonus applied for user:', user.id);
        } else {
          console.warn('Invite bonus skipped:', inviteResult.error);
        }
      } catch (e) {
        console.error('Failed to apply invite bonus:', e);
      }
    }

    console.log('Signup success:', { userId: user.id });

    const userPayload = {
      id: user.id,
      email: requiresVerification ? publicEmail(user) : null,
      username: user.username,
      display_name: user.display_name,
      email_verified: 0,
    };

    // メール未登録ならそのままログイン状態にする（ログイン摩擦の解消）
    if (!requiresVerification) {
      const { accessToken, refreshToken } = await issueSessionTokens(user.id, user.username, undefined, getClientIp(request), request.headers.get('user-agent') || 'unknown');
      const csrfToken = generateCSRFToken();
      const keepNote = generatedPassphrase
        ? 'パスフレーズを自動発行しました。この画面を閉じると再表示できないので、必ず控えてください。'
        : 'アカウント番号は必ず控えてください。';
      const response = NextResponse.json({
        data: { user: userPayload, accessToken, accountNumber, initialPassphrase: generatedPassphrase, loginKey },
        message: inviteBonus
          ? `登録が完了しました。招待ボーナス50 MSCを獲得！${keepNote}`
          : `登録が完了しました。${keepNote}`,
      });
      response.cookies.set('refreshToken', refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60,
        path: '/',
      });
      response.cookies.set('csrfToken', csrfToken, {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60,
        path: '/',
      });
      // アクセストークンをHttpOnly Cookieにも設定（ヘッダー未付与のfetchでも認証を通す）
      response.cookies.set('accessToken', accessToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 15 * 60,
        path: '/',
      });
      return response;
    }

    return NextResponse.json({
      data: { user: userPayload, accountNumber, initialPassphrase: generatedPassphrase, loginKey },
      message: inviteBonus
        ? '登録が完了しました。招待ボーナス50 MSCを獲得！メールアドレスの確認をお願いします。'
        : '登録が完了しました。メールアドレスの確認をお願いします。',
    });
  } catch (error: unknown) {
    // 本番環境ではエラー詳細を隠す
    if (process.env.NODE_ENV === "production") {
      console.error('Signup error occurred');
      // 重複エラーの場合のみユーザーフレンドリーなメッセージ
      const isDuplicate = error instanceof Error && error.message.includes('既に使用されています');
      const errorMessage = isDuplicate
        ? error.message
        : '登録処理中にエラーが発生しました';
      return NextResponse.json(
        { error: errorMessage },
        { status: isDuplicate ? 409 : 500 }
      );
    } else {
      console.error('Signup error:', error);
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'Internal server error' },
        { status: 500 }
      );
    }
  }
}
