import { NextRequest, NextResponse } from 'next/server';
import { verifyUserEmail } from '@/lib/models/user';
import { getSiteBaseUrl } from '@/lib/siteUrl';
import { readFormDataLimited } from '@/lib/middleware/readBodyLimited';

const TOKEN_PATTERN = /^[a-f0-9]{64}$/i;

function redirectToLogin(request: NextRequest, query: string, status = 307) {
  return NextResponse.redirect(new URL('/?modal=login&' + query, getSiteBaseUrl(request)), status);
}

// メール内のリンクは GET で開かれる。メールセキュリティスキャナの
// プリフェッチでトークンが消費されないよう、GET では検証せず確認ボタンだけを返す。
function confirmationPage(token: string) {
  const html = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>メールアドレスの確認 - Sikotter</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0f172a; color: #e2e8f0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { width: min(92vw, 420px); padding: 32px; border-radius: 16px; background: #1e293b; box-shadow: 0 12px 40px rgba(0,0,0,.35); text-align: center; }
  h1 { margin: 0 0 12px; font-size: 1.35rem; }
  p { margin: 0 0 24px; line-height: 1.7; color: #cbd5e1; }
  button { width: 100%; padding: 14px 18px; border: 0; border-radius: 10px; background: #3b82f6; color: #fff; font-size: 1rem; font-weight: 700; cursor: pointer; }
  button:hover { background: #2563eb; }
</style>
</head>
<body>
<main>
  <h1>メールアドレスの確認</h1>
  <p>下のボタンを押すと、このメールアドレスの確認が完了します。</p>
  <form method="post" action="/api/auth/verify">
    <input type="hidden" name="token" value="${token}">
    <button type="submit">メールアドレスを確認する</button>
  </form>
</main>
</body>
</html>`;
  return new NextResponse(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
    },
  });
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token');

  if (!token) {
    return redirectToLogin(request, 'verify_error=missing_token');
  }

  if (!TOKEN_PATTERN.test(token)) {
    return redirectToLogin(request, 'verify_error=invalid_token');
  }

  return confirmationPage(token);
}

export async function POST(request: NextRequest) {
  try {
    const form = await readFormDataLimited(request, 16 * 1024);
    if (!form) {
      return redirectToLogin(request, 'verify_error=invalid_token', 303);
    }
    const token = form.get('token');

    if (typeof token !== 'string' || !token) {
      return redirectToLogin(request, 'verify_error=missing_token', 303);
    }

    if (!TOKEN_PATTERN.test(token)) {
      return redirectToLogin(request, 'verify_error=invalid_token', 303);
    }

    const success = await verifyUserEmail(token);

    if (!success) {
      return redirectToLogin(request, 'verify_error=expired_token', 303);
    }

    return redirectToLogin(request, 'verified=true', 303);
  } catch (error: unknown) {
    console.error('Verification error:', error);
    return redirectToLogin(request, 'verify_error=server_error', 303);
  }
}
