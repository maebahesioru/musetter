import { createTransport, type Transporter } from "nodemailer";
import { Resend } from "resend";

const env = process.env,
  user = env.SMTP_USER || "",
  pass = env.SMTP_PASS || "",
  port = Number(env.SMTP_PORT || 587),
  from = env.EMAIL_FROM || "noreply@yourdomain.com";
let smtp: Transporter | undefined, resend: Resend | undefined;

export const isMailConfigured = () =>
  !!((user && pass) || (env.RESEND_API_KEY && env.RESEND_API_KEY !== "your_resend_api_key_here"));
const send = async (to: string, subject: string, html: string) => {
  const mail = { from, to, subject, html };
  if (user && pass) {
    smtp ??= createTransport({
      host: env.SMTP_HOST || "smtp.gmail.com",
      port,
      secure: port === 465,
      requireTLS: port !== 465,
      auth: { user, pass },
    });
    return {
      success: true,
      data: { id: (await smtp.sendMail(mail)).messageId, transport: "smtp" },
    };
  }
  const { data, error } = await (resend ??= new Resend(env.RESEND_API_KEY)).emails.send(mail);
  return error
    ? { success: false, error }
    : { success: true, data: { ...data, transport: "resend" } };
};

const STYLE = `body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
.container { background-color: #ffffff; border-radius: 8px; padding: 40px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
.logo { text-align: center; margin-bottom: 30px; }
h1 { color: #1da1f2; font-size: 24px; margin-bottom: 20px; }
.button { display: inline-block; background-color: #1da1f2; color: #ffffff !important; text-decoration: none; padding: 12px 30px; border-radius: 25px; font-weight: bold; margin: 20px 0; }
.footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #e1e8ed; font-size: 12px; color: #657786; }
.link { color: #1da1f2; word-break: break-all; }`;
const escape = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
const paragraphs = (...lines: string[]) => lines.map((s) => `<p>${s}</p>`).join("\n      ");

const mailer =
  (mail: {
    log: string;
    title: string;
    logo?: string;
    intro: string[];
    button: string;
    hours?: number;
    ignore: string;
  }) =>
  async (to: string, url: string, name: string): Promise<{ success: boolean; error?: unknown }> => {
    const { log, title, logo = "Musetter", intro, button, hours, ignore } = mail;
    const html = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8"><style>${STYLE}</style></head>
  <body>
    <div class="container">
      <div class="logo"><h1>${logo}</h1></div>
      <h1>${title}</h1>
      ${paragraphs(`こんにちは、${escape(name)}さん`, ...intro)}
      <div style="text-align: center;"><a href="${url}" class="button">${button}</a></div>
      ${paragraphs(
        ...(hours
          ? [`このリンクは${hours}時間有効です。1回使用するとその時点で無効になります。`]
          : []),
        "ボタンが機能しない場合は、以下のURLをブラウザにコピー＆ペーストしてください：",
      )}
      <p class="link">${url}</p>
      <div class="footer">
        ${paragraphs(
          "このメールに心当たりがない場合は、" + ignore,
          `© ${new Date().getFullYear()} Musetter. All rights reserved.`,
        )}
      </div>
    </div>
  </body>
</html>`;
    try {
      const result = await send(to, title + " - Musetter", html);
      if (result.success) console.log(log + " sent successfully:", result.data);
      else console.error(log + " send error:", result.error);
      return result;
    } catch (error) {
      console.error(log + " send exception:", error);
      return { success: false, error };
    }
  };
export const sendVerificationEmail = mailer({
  log: "Email",
  title: "メールアドレスの確認",
  logo: "🎵 Musetter",
  intro: [
    "Musetterへのご登録ありがとうございます。",
    "以下のボタンをクリックして、メールアドレスの確認を完了してください：",
  ],
  button: "メールアドレスを確認する",
  ignore: "無視していただいて構いません。",
});
export const sendPasswordResetEmail = mailer({
  log: "Password reset email",
  title: "パスワードの再設定",
  intro: [
    "パスワード再設定のリクエストを受け付けました。以下のボタンから新しいパスワードを設定してください。",
  ],
  button: "パスワードを再設定する",
  hours: 1,
  ignore: "誰にも共有せず無視してください。パスワードは変更されません。",
});
export const sendRecoveryEmail = mailer({
  log: "Recovery email",
  title: "2段階認証の解除",
  intro: ["2段階認証の解除リクエストを受け付けました。以下のボタンから手続きを完了してください。"],
  button: "2段階認証を解除する",
  hours: 24,
  ignore: "誰にも共有せず無視してください。2段階認証は解除されません。",
});
