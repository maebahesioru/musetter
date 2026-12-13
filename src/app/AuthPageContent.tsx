"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AuthModal } from "./AuthModal";

type Props = {
  modal?: string;
  verified?: string;
  verifyError?: string;
  refCode?: string;
};

export default function AuthPageContent({ modal, verified, verifyError, refCode }: Props) {
  const [isLogin, setIsLogin] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [resendEmail, setResendEmail] = useState("");
  const [resendBusy, setResendBusy] = useState(false);
  const [resendNotice, setResendNotice] = useState("");
  const router = useRouter();

  const handleResendVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setResendBusy(true);
    setResendNotice("");
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: resendEmail.trim() }),
      });
      const data = await res.json();
      setResendNotice(data.message || data.error || "確認メールを再送信しました。");
    } catch {
      setResendNotice("確認メールの再送信に失敗しました。時間をおいて再試行してください。");
    } finally {
      setResendBusy(false);
    }
  };

  useEffect(() => {
    const userId = localStorage.getItem("userId");
    if (userId) {
      router.push("/home");
      return;
    }

    // 招待コードを保存
    if (refCode) {
      sessionStorage.setItem("inviteCode", refCode.toUpperCase());
      // 新規登録モーダルを開く
      setIsLogin(false);
      setShowModal(true);
    }

    // メール認証成功
    if (verified === "true") {
      setVerifyMessage({ type: "success", text: "メールアドレスの確認が完了しました。ログインしてください。" });
      setIsLogin(true);
      setShowModal(true);
    }
    // メール認証エラー
    else if (verifyError) {
      const errorMessages: Record<string, string> = {
        missing_token: "確認トークンが見つかりません。",
        invalid_token: "無効な確認リンクです。",
        expired_token: "確認リンクの有効期限が切れているか、既に使用されています。再度登録してください。",
        server_error: "サーバーエラーが発生しました。しばらく待ってから再試行してください。",
      };
      setVerifyMessage({ type: "error", text: errorMessages[verifyError] || "確認処理中にエラーが発生しました。" });
      setIsLogin(true);
      setShowModal(true);
    }
    else if (modal === "login") {
      setIsLogin(true);
      setShowModal(true);
    } else if (modal === "signup") {
      setIsLogin(false);
      setShowModal(true);
    }
  }, [router, modal, verified, verifyError, refCode]);

  const openModal = (login: boolean) => {
    setIsLogin(login);
    setShowModal(true);
    // URLを更新するがページ遷移はしない
    window.history.pushState({}, "", login ? "/?modal=login" : "/?modal=signup");
  };

  return (
    <div className="flex flex-col md:flex-row min-h-screen bg-black">
      <div className="flex md:flex-1 items-center justify-center py-8 md:py-0">
        <img src="/logo.png" alt="Sikotter Logo" className="h-32 md:h-80 w-auto" />
      </div>

      <div className="flex md:flex-1 items-center justify-center px-6 md:px-8 pb-8 md:pb-0">
        <div className="w-full max-w-md space-y-6 md:space-y-10">
          <div>
            <h1 className="text-3xl md:text-6xl font-bold text-white mb-4 md:mb-10">ヒカマニの話題が、ここに。</h1>
            <h2 className="text-xl md:text-3xl font-bold text-white">今すぐ参加しましょう。</h2>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-gray-700 bg-gray-950 px-4 py-3 md:px-5 md:py-4">
              <p className="text-white text-sm md:text-base font-bold mb-1.5">
                アカウント番号とパスフレーズで登録・ログイン
              </p>
              <p className="text-gray-400 text-xs md:text-sm leading-relaxed">
                登録すると<span className="font-mono text-white"> XXXX-XXXX-XXXX </span>形式のアカウント番号と
                パスフレーズが自動発行されます。
                メールアドレスもSNS連携も不要で、番号とパスフレーズだけでログインできます。
              </p>
            </div>

            <button
              type="button"
              onClick={() => openModal(false)}
              className="w-full rounded-full bg-white px-4 py-2.5 font-bold text-black hover:bg-gray-200"
            >
              アカウントを作成
            </button>

            <p className="text-xs text-gray-500">
              アカウントを登録することにより、
              <a href="/terms" className="text-blue-400 hover:text-blue-300 hover:underline">利用規約</a>と
              <a href="/privacy" className="text-blue-400 hover:text-blue-300 hover:underline">プライバシーポリシー</a>
              （<a href="/cookies" className="text-blue-400 hover:text-blue-300 hover:underline">Cookieの使用を含む</a>）に同意したとみなされます。
            </p>
          </div>

          <div className="space-y-3 md:space-y-5">
            <p className="text-white font-bold text-base md:text-lg">アカウントをお持ちの場合</p>
            <button
              type="button"
              onClick={() => openModal(true)}
              className="w-full rounded-full border border-gray-700 px-4 py-2.5 font-bold text-white hover:bg-white/10"
            >
              ログイン
            </button>
            <p className="text-xs text-gray-500 leading-relaxed">
              アカウント番号（<span className="font-mono text-gray-400">XXXX-XXXX-XXXX</span>）または @ユーザー名を入力してください。
            </p>
          </div>

          {/* 確認メールの再送（認証リンクが期限切れ・届かない場合） */}
          {(verifyError === "expired_token" || verifyError === "invalid_token" || verifyError === "missing_token") && (
            <form onSubmit={handleResendVerification} className="rounded-xl border border-gray-700 bg-gray-950 px-4 py-4 space-y-3">
              <p className="text-white text-sm font-bold">確認メールを再送信する</p>
              <p className="text-gray-400 text-xs leading-relaxed">
                登録したメールアドレスを入力してください。新しい確認リンクを送信します。
              </p>
              <input
                type="email"
                placeholder="メールアドレス"
                value={resendEmail}
                onChange={(e) => setResendEmail(e.target.value)}
                className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none"
                required
              />
              {resendNotice && <p className="text-xs text-gray-300 whitespace-pre-wrap">{resendNotice}</p>}
              <button
                type="submit"
                disabled={resendBusy}
                className="w-full rounded-full border border-gray-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/10 disabled:opacity-50"
              >
                {resendBusy ? "送信中..." : "確認メールを再送信"}
              </button>
            </form>
          )}

          {/* メール認証メッセージ */}
          {verifyMessage && (
            <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-lg shadow-lg ${
              verifyMessage.type === "success" ? "bg-green-600" : "bg-red-600"
            } text-white font-medium`}>
              {verifyMessage.text}
              <button
                type="button"
                onClick={() => setVerifyMessage(null)}
                className="ml-4 hover:opacity-80"
              >
                ✕
              </button>
            </div>
          )}

          {showModal && (
            <AuthModal
              isLogin={isLogin}
              onClose={() => {
                setShowModal(false);
                setVerifyMessage(null);
              }}
              onToggleMode={() => setIsLogin(!isLogin)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
