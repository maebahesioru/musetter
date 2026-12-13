"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/context/AuthContext";
import { validatePasswordRequirements } from "@/lib/passwordStrength";
import { copyToClipboard } from "@/lib/clipboard";

interface AuthModalProps {
  isLogin: boolean;
  onClose: () => void;
  onToggleMode: () => void;
}

export function AuthModal({ isLogin, onClose, onToggleMode }: AuthModalProps) {
  const router = useRouter();
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [newAccountNumber, setNewAccountNumber] = useState("");
  const [newPassphrase, setNewPassphrase] = useState("");
  // パスフレーズは既定で自動発行（取引所型）。自分で決めたい人だけ手入力に切り替える。
  const [autoPassphrase, setAutoPassphrase] = useState(true);
  const [autoLoggedIn, setAutoLoggedIn] = useState(false);
  // 2段階認証が有効なアカウント用
  const [needs2FA, setNeeds2FA] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [newLoginKey, setNewLoginKey] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState("");
  // 発行パネルに切り替わったらモーダルのスクロールを先頭へ戻す
  // （戻さないと sticky ヘッダーの下に見出しが潜り込んで欠けて見える）
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (newAccountNumber) scrollRef.current?.scrollTo({ top: 0 });
  }, [newAccountNumber]);

  const handleClose = () => {
    setUsername("");
    setPassword("");
    setConfirmPassword("");
    setDisplayName("");
    setHandle("");
    setError("");
    setSuccess("");
    setNewAccountNumber("");
    setAutoLoggedIn(false);
    onClose();
    router.push("/");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      if (isLogin) {
        // アカウント番号 / ユーザー名のいずれも受け付ける
        const identifier = username.trim();
        const response = await fetch("/api/auth/signin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier, email: identifier, password, totpCode: twoFactorCode || undefined }),
        });

        const result = await response.json().catch(() => ({ error: "サーバーからの応答が不正です" }));

        if (!response.ok || result.error) {
          if (result.requires2FA) {
            setNeeds2FA(true);
            setError(result.error || "2段階認証コードを入力してください");
          } else {
          const errorMsg = (result.error || "ログインに失敗しました").toLowerCase();
          if (errorMsg.includes("email not confirmed") || errorMsg.includes("email_not_confirmed")) {
            setError("メールアドレスが確認されていません。登録時に送信された確認メールをご確認ください。");
          } else if (errorMsg.includes("invalid") || errorMsg.includes("credentials")) {
            setError("アカウント番号・ユーザー名のいずれか、またはパスフレーズが正しくありません");
          } else {
            setError(`ログインに失敗しました: ${result.error}`);
          }
          }
        } else if (result.data?.user) {
          const { user, accessToken } = result.data;
          login(user.id, user.username, user.display_name, accessToken);
          router.push("/home");
        }
      } else {
        // 自動発行の場合はサーバーが生成するので、ここでは検査しない。
        // 自分で決める場合のみ、サーバー (@/lib/passwordStrength) と同じ規則で先に検査する
        // （以前はこの検査が「8文字以上＋英字と数字」だけで、送信後に 400 を踏んでいた）。
        if (!autoPassphrase) {
          const passwordCheck = validatePasswordRequirements(password);
          if (!passwordCheck.valid) {
            setError(passwordCheck.errors[0].replace(/パスワード/g, "パスフレーズ"));
            setIsLoading(false);
            return;
          }
          if (password !== confirmPassword) {
            setError("パスフレーズが一致しません");
            setIsLoading(false);
            return;
          }
        }

        // 招待コードを取得
        const inviteCode = sessionStorage.getItem("inviteCode");

        const payload: Record<string, string> = { username: handle, displayName };
        if (!autoPassphrase) payload.password = password;
        if (inviteCode) payload.inviteCode = inviteCode;

        const response = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        // 招待コードを使用したらクリア
        if (inviteCode) {
          sessionStorage.removeItem("inviteCode");
        }

        const result = await response.json().catch(() => ({ error: "サーバーからの応答が不正です" }));

        if (!response.ok || result.error) {
          if (result.error?.includes("already registered")) {
            setError("このユーザー名は既に使われています");
          } else {
            setError(result.error || "アカウント作成に失敗しました");
          }
        } else if (result.data?.user) {
          const { user, accessToken, accountNumber, initialPassphrase } = result.data;
          if (accountNumber) setNewAccountNumber(accountNumber);
          if (initialPassphrase) setNewPassphrase(initialPassphrase);
          if (result.data.loginKey) setNewLoginKey(result.data.loginKey);
          if (accessToken) {
            login(user.id, user.username, user.display_name, accessToken);
            setAutoLoggedIn(true);
          }
          setSuccess(result.message || "アカウントを作成しました。");
        }
      }
    } catch (err) {
      setError("エラーが発生しました");
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoginKeyFile = async (file: File) => {
    setKeyError("");
    setKeyBusy(true);
    try {
      const text = await file.text();
      const response = await fetch("/api/auth/login-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: text }),
      });
      const result = await response.json().catch(() => ({ error: "サーバーからの応答が不正です" }));
      if (!response.ok || result.error) {
        setKeyError(result.error || "ログインキーでのログインに失敗しました");
        return;
      }
      const {
        user,
        accessToken,
        legacyLogin,
        loginKey,
        loginKeyFile,
        loginKeyFileName: issuedKeyFileName,
      } = result.data;

      // 旧形式の控え（アカウント番号＋パスフレーズ）でもログインできた場合は、
      // サーバ側で新しいログインキーが発行されている。次回からキーだけで入れるよう
      // その場で .txt として自動保存する。
      if (legacyLogin && loginKey && loginKeyFile) {
        try {
          const blob = new Blob([loginKeyFile], { type: "text/plain;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = issuedKeyFileName || `musetter-login-key-${user.username}.txt`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 2000);
        } catch (err) {
          console.error("login key auto-download failed", err);
        }
      }

      login(user.id, user.username, user.display_name, accessToken);
      router.push("/home");
    } catch {
      setKeyError("ファイルを読み込めませんでした");
    } finally {
      setKeyBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-2 md:p-4">
      <div ref={scrollRef} className="bg-black border border-gray-700 rounded-2xl w-full max-w-xl max-h-[95vh] overflow-y-auto relative" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-3 md:p-4 border-b border-gray-700 sticky top-0 bg-black z-10">
          <button type="button" onClick={handleClose} className="text-white hover:bg-gray-800 rounded-full p-2" aria-label="閉じる">
            <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
          <img src="/logo.png" alt="Logo" className="h-6 md:h-8 w-auto" />
          <div className="w-9" />
        </div>

        <div className="p-4 md:p-8">
          {/* 発行パネル表示中は見出しが重複するので出さない（縦も節約できる） */}
          {!newAccountNumber && (
            <>
              <h3 className="text-xl md:text-3xl font-bold text-white mb-1 md:mb-2">
                {isLogin ? "Musetterにログイン" : "アカウントを作成"}
              </h3>
              <p className="text-gray-400 text-xs md:text-sm mb-4 md:mb-8">
                {isLogin
                  ? "アカウント番号とパスフレーズを入力してください。"
                  : "登録するとアカウント番号（XXXX-XXXX-XXXX）が発行されます。メールアドレスは不要です。"}
              </p>
            </>
          )}

          {newAccountNumber ? (
            <AccountNumberPanel
              accountNumber={newAccountNumber}
              passphrase={newPassphrase}
              loginKey={newLoginKey}
              handle={handle}
              autoLoggedIn={autoLoggedIn}
              onDone={() => {
                if (autoLoggedIn) {
                  router.push("/home");
                } else {
                  setNewAccountNumber("");
                  onToggleMode();
                }
              }}
            />
          ) : isLogin ? (
            <LoginForm
              username={username}
              setUsername={setUsername}
              password={password}
              setPassword={setPassword}
              error={error}
              success={success}
              isLoading={isLoading}
              onSubmit={handleSubmit}
              onToggleMode={onToggleMode}
              onLoginKeyFile={handleLoginKeyFile}
              loginKeyBusy={keyBusy}
              loginKeyError={keyError}
              needs2FA={needs2FA}
              twoFactorCode={twoFactorCode}
              setTwoFactorCode={setTwoFactorCode}
            />
          ) : (
            <SignupForm
              displayName={displayName}
              setDisplayName={setDisplayName}
              handle={handle}
              setHandle={setHandle}
              autoPassphrase={autoPassphrase}
              setAutoPassphrase={setAutoPassphrase}
              password={password}
              setPassword={setPassword}
              confirmPassword={confirmPassword}
              setConfirmPassword={setConfirmPassword}
              error={error}
              success={success}
              isLoading={isLoading}
              onSubmit={handleSubmit}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function LoginForm({
  username, setUsername, password, setPassword, error, success, isLoading, onSubmit, onToggleMode,
  onLoginKeyFile, loginKeyBusy, loginKeyError, needs2FA, twoFactorCode, setTwoFactorCode,
}: {
  username: string; setUsername: (v: string) => void;
  password: string; setPassword: (v: string) => void;
  error: string; success: string; isLoading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onToggleMode: () => void;
  onLoginKeyFile: (file: File) => void;
  loginKeyBusy: boolean;
  loginKeyError: string;
  needs2FA: boolean;
  twoFactorCode: string;
  setTwoFactorCode: (v: string) => void;
}) {
  return (
    <>
      <form onSubmit={onSubmit} className="space-y-3 md:space-y-5">
        <div>
          <input
            type="text"
            placeholder="アカウント番号 / @ユーザー名"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 md:py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none"
            autoComplete="username"
            required
          />
          <p className="text-gray-500 text-xs mt-1.5">
            アカウント番号は登録時に発行された <span className="font-mono">XXXX-XXXX-XXXX</span> の12桁です。@ユーザー名でもログインできます。
          </p>
        </div>
        <input
          type="password"
          placeholder="パスフレーズ"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 md:py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none"
          autoComplete="current-password"
          required
        />
        {needs2FA && (
          <div>
            <input
              type="text"
              inputMode="numeric"
              placeholder="2段階認証コード（6桁）"
              value={twoFactorCode}
              onChange={(e) => setTwoFactorCode(e.target.value)}
              className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 md:py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none font-mono tracking-widest"
              autoComplete="one-time-code"
            />
            <p className="text-gray-500 text-xs mt-1.5">
              認証アプリの6桁コード、またはバックアップコードを入力してください。
            </p>
          </div>
        )}
        {error && <p className="text-red-500 text-sm">{error}</p>}
        {success && <p className="text-green-500 text-sm">{success}</p>}
        <button type="submit" disabled={isLoading} className="w-full rounded-full bg-white px-4 py-2.5 md:py-3 text-sm md:text-base font-bold text-black hover:bg-gray-200 disabled:opacity-50">
          {isLoading ? "処理中..." : "ログイン"}
        </button>
        <Link href="/i/flow/reset-password" className="block w-full rounded-full border border-gray-700 px-4 py-2.5 md:py-3 text-sm md:text-base font-bold text-white hover:bg-white/10 text-center">
          パスフレーズを忘れた場合はこちら
        </Link>
        <Link href="/i/flow/recovery" className="block text-center text-xs md:text-sm text-gray-400 hover:text-white hover:underline">
          2段階認証が使えない場合はこちら
        </Link>

        <div className="flex items-center gap-3 pt-1">
          <span className="h-px flex-1 bg-gray-800" />
          <span className="text-xs text-gray-500">または</span>
          <span className="h-px flex-1 bg-gray-800" />
        </div>

        <label
          className={"block w-full rounded-full border border-primary/70 bg-primary/5 px-4 py-2.5 md:py-3 text-sm md:text-base font-bold text-white text-center " + (loginKeyBusy ? "opacity-50" : "cursor-pointer hover:bg-primary/15")}
        >
          {loginKeyBusy ? "確認中..." : "ログインキーファイルでログイン"}
          <input
            type="file"
            accept=".txt,text/plain"
            className="hidden"
            disabled={loginKeyBusy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onLoginKeyFile(file);
              e.target.value = "";
            }}
          />
        </label>
        <p className="text-gray-500 text-xs text-center leading-relaxed">
          登録時に保存した <span className="font-mono">musetter-login-key-….txt</span> を選ぶだけでログインできます。パスフレーズの入力は不要です。
          <br />
          以前の控え（<span className="font-mono">musetter-account-….txt</span>）でもログインできます。その場合は新しいログインキーが自動で保存されます。
        </p>
        {loginKeyError && <p className="text-red-500 text-sm">{loginKeyError}</p>}
      </form>
      <p className="text-gray-500 text-sm text-center mt-4 md:mt-8">
        アカウントをお持ちでない場合は
        <button type="button" onClick={onToggleMode} className="text-blue-400 hover:underline ml-1">登録</button>
      </p>
    </>
  );
}

function SignupForm({
  displayName, setDisplayName, handle, setHandle,
  autoPassphrase, setAutoPassphrase,
  password, setPassword, confirmPassword, setConfirmPassword,
  error, success, isLoading, onSubmit,
}: {
  displayName: string; setDisplayName: (v: string) => void;
  handle: string; setHandle: (v: string) => void;
  autoPassphrase: boolean; setAutoPassphrase: (v: boolean) => void;
  password: string; setPassword: (v: string) => void;
  confirmPassword: string; setConfirmPassword: (v: string) => void;
  error: string; success: string; isLoading: boolean;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-3 md:space-y-5">
      <input type="text" placeholder="名前" value={displayName} onChange={(e) => setDisplayName(e.target.value)}
        className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 md:py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none" required />
      <div className="flex items-center rounded border border-gray-700 bg-transparent focus-within:border-primary">
        <span className="pl-4 text-gray-500">@</span>
        <input type="text" placeholder="username" value={handle} onChange={(e) => setHandle(e.target.value)}
          className="flex-1 bg-transparent px-2 py-2.5 md:py-3 text-white placeholder:text-gray-500 outline-none" required pattern="[a-zA-Z0-9_]{1,20}" minLength={1} maxLength={20} title="ユーザー名は1〜20文字の英数字とアンダースコアのみ" autoComplete="username" />
      </div>
      <div>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="パスフレーズの決め方">
          <button
            type="button"
            onClick={() => setAutoPassphrase(true)}
            aria-pressed={autoPassphrase}
            className={`rounded-lg border px-3 py-2 text-xs md:text-sm font-bold transition ${autoPassphrase ? "border-primary bg-primary/10 text-white" : "border-gray-700 text-gray-400 hover:bg-white/5"}`}
          >
            自動発行（推奨）
          </button>
          <button
            type="button"
            onClick={() => setAutoPassphrase(false)}
            aria-pressed={!autoPassphrase}
            className={`rounded-lg border px-3 py-2 text-xs md:text-sm font-bold transition ${!autoPassphrase ? "border-primary bg-primary/10 text-white" : "border-gray-700 text-gray-400 hover:bg-white/5"}`}
          >
            自分で決める
          </button>
        </div>
        {autoPassphrase ? (
          <p className="text-gray-500 text-xs mt-2 leading-relaxed">
            こちらで強いパスフレーズ（20文字）を自動発行します。登録直後に一度だけ表示されるので、その場で控えてください。あとから設定画面で変更できます。
          </p>
        ) : (
          <div className="mt-2 space-y-3">
            <div>
              <input type="password" placeholder="パスフレーズ" value={password} onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 md:py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none" required minLength={8} autoComplete="new-password" />
              <p className="text-gray-500 text-xs mt-1.5">8文字以上で、大文字・小文字・数字・記号（!@#$% など）をすべて含めてください。「123」「abc」のような連続や、同じ文字の3回以上の繰り返しは使えません。このパスフレーズは復旧できないため、必ず控えてください。</p>
            </div>
            <input type="password" placeholder="パスフレーズ（確認）" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded border border-gray-700 bg-transparent px-4 py-2.5 md:py-3 text-white placeholder:text-gray-500 focus:border-primary focus:outline-none" required minLength={8} autoComplete="new-password" />
          </div>
        )}
      </div>
      {error && <p className="text-red-500 text-sm">{error}</p>}
      {success && <p className="text-green-500 text-sm">{success}</p>}
      <button type="submit" disabled={isLoading} className="w-full rounded-full bg-white px-4 py-2.5 md:py-3 text-sm md:text-base font-bold text-black hover:bg-gray-200 disabled:opacity-50">
        {isLoading ? "処理中..." : "アカウントを作成"}
      </button>
    </form>
  );
}

function AccountNumberPanel({
  accountNumber, passphrase, loginKey, handle, autoLoggedIn, onDone,
}: {
  accountNumber: string;
  passphrase: string;
  loginKey?: string;
  handle: string;
  autoLoggedIn: boolean;
  onDone: () => void;
}) {
  const [copied, setCopied] = useState<"number" | "pass" | "all" | null>(null);
  const [saved, setSaved] = useState(false);

  const copyText = async (text: string, kind: "number" | "pass" | "all") => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(kind);
      setTimeout(() => setCopied((c) => (c === kind ? null : c)), 2000);
    } else {
      setCopied(null);
      alert("コピーできませんでした。手動で選択してコピーしてください");
    }
  };

  const accountText = "アカウント番号: " + accountNumber;
  const passText = passphrase ? "パスフレーズ: " + passphrase : "";
  const keyText = loginKey ? "ログインキー: " + loginKey : "";
  const allText = [accountText, passText, keyText].filter(Boolean).join("\n");

  const loginKeyFileText = [
    "Musetter ログインキー",
    "=====================",
    "",
    "このファイルをログイン画面にアップロードすると、パスフレーズを入力せずにログインできます。",
    "このファイルはパスフレーズと同じ扱いです。他人に渡したり、公開の場所に置いたりしないでください。",
    "",
    accountText,
    ...(handle ? ["ユーザー名: @" + handle] : []),
    ...(keyText ? [keyText] : []),
    "",
    "発行日時: " + new Date().toISOString(),
    "",
  ].join("\n");

  const downloadLoginKey = () => {
    const blob = new Blob([loginKeyFileText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "musetter-login-key-" + (handle || accountNumber) + ".txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const download = () => {
    const lines = [
      "Musetter アカウント情報",
      "",
      accountText,
      ...(passphrase ? [passText] : []),
      ...(loginKey ? [keyText] : []),
      ...(handle ? [`ユーザー名: @${handle}`] : []),
      "",
      "このファイルは他人に見られない場所に保管してください。",
      "パスフレーズを忘れると復旧できません。",
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `musetter-account-${accountNumber}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3 md:space-y-4">
      <div>
        <h3 className="text-xl md:text-2xl font-bold text-white mb-2">アカウントを発行しました</h3>
        <p className="text-gray-400 text-sm">
          パスフレーズは<span className="font-bold text-white">この画面でしか表示されません</span>。閉じる前に必ず控えてください。
        </p>
      </div>

      <div className="rounded-xl border border-gray-700 bg-gray-900 p-4 md:p-6 text-center">
        <p className="text-gray-500 text-xs mb-1">アカウント番号（ログインID）</p>
        <p className="font-mono text-2xl md:text-3xl tracking-[0.2em] text-white select-all break-all">{accountNumber}</p>
      </div>

      {passphrase && (
        <div className="rounded-xl border border-primary/60 bg-primary/5 p-4 md:p-6 text-center">
          <p className="text-gray-400 text-xs mb-1">パスフレーズ</p>
          <p className="font-mono text-xl md:text-2xl tracking-[0.15em] text-white select-all break-all">{passphrase}</p>
          <button
            type="button"
            onClick={() => copyText(passText.replace(/^パスフレーズ: /, ""), "pass")}
            className="mt-3 w-full rounded-full border border-gray-600 px-4 py-2 text-xs md:text-sm font-bold text-white hover:bg-white/10"
          >
            {copied === "pass" ? "コピーしました" : "パスフレーズをコピー"}
          </button>
        </div>
      )}

      {loginKey && (
        <div className="rounded-xl border border-gray-700 bg-gray-900 p-4 md:p-6 text-center">
          <p className="text-gray-500 text-xs mb-1">ログインキー（ファイルでログイン）</p>
          <p className="font-mono text-sm md:text-base break-all text-white select-all">{loginKey}</p>
          <button
            type="button"
            onClick={downloadLoginKey}
            className="mt-3 w-full rounded-full bg-primary px-4 py-2 text-xs md:text-sm font-bold text-white hover:opacity-90"
          >
            ログインキーファイルを保存（.txt）
          </button>
          <p className="text-gray-500 text-xs mt-2 leading-relaxed">
            このファイルをログイン画面にアップロードすると、パスフレーズなしでログインできます。
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => copyText(allText, "all")}
          className="w-full rounded-full bg-white px-4 py-2.5 md:py-3 text-sm md:text-base font-bold text-black hover:bg-gray-200"
        >
          {copied === "all" ? "コピーしました" : passphrase ? "番号とパスフレーズをまとめてコピー" : "アカウント番号をコピー"}
        </button>
        <button
          type="button"
          onClick={download}
          className="w-full rounded-full border border-gray-700 px-4 py-2.5 md:py-3 text-sm md:text-base font-bold text-white hover:bg-white/10"
        >
          .txt ファイルで保存
        </button>
      </div>

      <div className="rounded-lg border border-amber-700/60 bg-amber-900/20 p-3 md:p-4">
        <p className="text-amber-300 text-xs md:text-sm leading-relaxed">
          パスフレーズを忘れると<span className="font-bold">復旧できません</span>。@ユーザー名でもログインできますが、パスフレーズは必要です。メールアドレスはあとから設定画面で追加できます。
        </p>
      </div>

      <label className="flex items-start gap-3 rounded-lg border border-gray-700 p-3 cursor-pointer hover:bg-white/5">
        <input
          type="checkbox"
          checked={saved}
          onChange={(e) => setSaved(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-primary"
        />
        <span className="text-gray-300 text-xs md:text-sm leading-relaxed">
          アカウント番号・パスフレーズ・ログインキーを控えました（この画面を閉じると再表示できません）
        </span>
      </label>

      <button
        type="button"
        onClick={onDone}
        disabled={!saved}
        className="w-full rounded-full bg-white px-4 py-2.5 md:py-3 text-sm md:text-base font-bold text-black hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {autoLoggedIn ? "Musetterをはじめる" : "ログイン画面へ"}
      </button>
    </div>
  );
}
