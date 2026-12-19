import { Resend } from 'resend';
import nodemailer, { type Transporter } from 'nodemailer';

// Resend はキー未設定だとコンストラクタで throw するため遅延生成する
let resendClient: Resend | null = null;
function getResend(): Resend {
  if (!resendClient) resendClient = new Resend(process.env.RESEND_API_KEY);
  return resendClient;
}

// 送信経路は 2 系統。SMTP_USER/SMTP_PASS があれば SMTP（Gmail 等）を優先し、
// 無ければ従来どおり Resend を使う。Resend はドメイン検証が済むまで外部宛に送れないため。
const SMTP_HOST = process.env.SMTP_HOST || 'smtp.gmail.com';
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';
const MAIL_FROM = process.env.EMAIL_FROM || 'noreply@yourdomain.com';

// 送信経路が 1 つでも構成されているか（SMTP か Resend のキー）
export function isMailConfigured(): boolean {
  if (SMTP_USER && SMTP_PASS) return true;
  const key = process.env.RESEND_API_KEY || '';
  return Boolean(key) && key !== 'your_resend_api_key_here';
}

// メール本文へ差し込むユーザー由来の文字列は必ずエスケープする
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let transporter: Transporter | null = null;
function getTransporter(): Transporter | null {
  if (!SMTP_USER || !SMTP_PASS) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465,
      requireTLS: SMTP_PORT !== 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
  }
  return transporter;
}

async function sendMail(to: string, subject: string, html: string) {
  const t = getTransporter();
  if (t) {
    const info = await t.sendMail({ from: MAIL_FROM, to, subject, html });
    return { success: true, data: { id: info.messageId, transport: 'smtp' } };
  }
  const { data, error } = await getResend().emails.send({ from: MAIL_FROM, to, subject, html });
  if (error) return { success: false, error };
  return { success: true, data: { ...data, transport: 'resend' } };
}

const BASE_STYLE = [
  'body { font-family: -apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }',
  '.container { background-color: #ffffff; border-radius: 8px; padding: 40px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }',
  '.logo { text-align: center; margin-bottom: 30px; }',
  'h1 { color: #1da1f2; font-size: 24px; margin-bottom: 20px; }',
  '.button { display: inline-block; background-color: #1da1f2; color: #ffffff !important; text-decoration: none; padding: 12px 30px; border-radius: 25px; font-weight: bold; margin: 20px 0; }',
  '.footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #e1e8ed; font-size: 12px; color: #657786; }',
  '.link { color: #1da1f2; word-break: break-all; }',
].join('\n');

export async function sendVerificationEmail(
  email: string,
  verificationUrl: string,
  username: string
) {
  const html = ` 
    <!DOCTYPE html>
    <html>
      <head><meta charset="utf-8"><style>${BASE_STYLE}</style></head>
      <body>
        <div class="container">
          <div class="logo"><h1>🎵 Musetter</h1></div>
          <h1>メールアドレスの確認</h1>
          <p>こんにちは、${escapeHtml(username)}さん</p>
          <p>Musetterへのご登録ありがとうございます。</p>
          <p>以下のボタンをクリックして、メールアドレスの確認を完了してください：</p>
          <div style="text-align: center;">
            <a href="${verificationUrl}" class="button">メールアドレスを確認する</a>
          </div>
          <p>ボタンが機能しない場合は、以下のURLをブラウザにコピー＆ペーストしてください：</p>
          <p class="link">${verificationUrl}</p>
          <div class="footer">
            <p>このメールに心当たりがない場合は、無視していただいて構いません。</p>
            <p>© ${new Date().getFullYear()} Musetter. All rights reserved.</p>
          </div>
        </div>
      </body>
    </html>
  `;
  try {
    const result = await sendMail(email, 'メールアドレスの確認 - Musetter', html);
    if (!result.success) {
      console.error('Email send error:', result.error);
      return result;
    }
    console.log('Email sent successfully:', result.data);
    return result;
  } catch (error) {
    console.error('Email send exception:', error);
    return { success: false, error };
  }
}

// パスワード再設定メール
export async function sendPasswordResetEmail(
  email: string,
  resetUrl: string,
  username: string
) {
  const html = ` 
    <!DOCTYPE html>
    <html>
      <head><meta charset="utf-8"><style>${BASE_STYLE}</style></head>
      <body>
        <div class="container">
          <div class="logo"><h1>Musetter</h1></div>
          <h1>パスワードの再設定</h1>
          <p>こんにちは、${escapeHtml(username)}さん</p>
          <p>パスワード再設定のリクエストを受け付けました。以下のボタンから新しいパスワードを設定してください。</p>
          <div style="text-align: center;">
            <a href="${resetUrl}" class="button">パスワードを再設定する</a>
          </div>
          <p>このリンクは1時間有効です。1回使用するとその時点で無効になります。</p>
          <p>ボタンが機能しない場合は、以下のURLをブラウザにコピー＆ペーストしてください：</p>
          <p class="link">${resetUrl}</p>
          <div class="footer">
            <p>このメールに心当たりがない場合は、誰にも共有せず無視してください。パスワードは変更されません。</p>
            <p>&copy; ${new Date().getFullYear()} Musetter. All rights reserved.</p>
          </div>
        </div>
      </body>
    </html>
  `;
  try {
    const result = await sendMail(email, 'パスワードの再設定 - Musetter', html);
    if (!result.success) {
      console.error('Password reset email send error:', result.error);
      return result;
    }
    console.log('Password reset email sent successfully:', result.data);
    return result;
  } catch (error) {
    console.error('Password reset email send exception:', error);
    return { success: false, error };
  }
}

// 2段階認証の復旧メール（バックアップコードを紛失した場合）
export async function sendRecoveryEmail(
  email: string,
  recoveryUrl: string,
  username: string
) {
  const html = `
    <!DOCTYPE html>
    <html>
      <head><meta charset="utf-8"><style>${BASE_STYLE}</style></head>
      <body>
        <div class="container">
          <div class="logo"><h1>Musetter</h1></div>
          <h1>2段階認証の解除</h1>
          <p>こんにちは、${escapeHtml(username)}さん</p>
          <p>2段階認証の解除リクエストを受け付けました。以下のボタンから手続きを完了してください。</p>
          <div style="text-align: center;">
            <a href="${recoveryUrl}" class="button">2段階認証を解除する</a>
          </div>
          <p>このリンクは24時間有効です。1回使用するとその時点で無効になります。</p>
          <p>ボタンが機能しない場合は、以下のURLをブラウザにコピー＆ペーストしてください：</p>
          <p class="link">${recoveryUrl}</p>
          <div class="footer">
            <p>このメールに心当たりがない場合は、誰にも共有せず無視してください。2段階認証は解除されません。</p>
            <p>&copy; ${new Date().getFullYear()} Musetter. All rights reserved.</p>
          </div>
        </div>
      </body>
    </html>
  `;
  try {
    const result = await sendMail(email, '2段階認証の解除 - Musetter', html);
    if (!result.success) {
      console.error('Recovery email send error:', result.error);
      return result;
    }
    console.log('Recovery email sent successfully:', result.data);
    return result;
  } catch (error) {
    console.error('Recovery email send exception:', error);
    return { success: false, error };
  }
}
