export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-black text-white p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-4xl font-bold mb-8">プライバシーポリシー</h1>
        
        <div className="space-y-6 text-muted-foreground">
          <section>
            <h2 className="text-2xl font-bold text-white mb-4">1. 個人情報の収集</h2>
            <p>
              当社は、本サービスの提供にあたり、以下の個人情報を収集することがあります。
            </p>
            <ul className="list-disc list-inside space-y-2 ml-4 mt-2">
              <li>ユーザー名</li>
              <li>表示名</li>
              <li>メールアドレス（OAuth認証時）</li>
              <li>プロフィール情報</li>
              <li>投稿内容</li>
              <li>利用履歴</li>
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">2. 個人情報の利用目的</h2>
            <p className="mb-2">収集した個人情報は、以下の目的で利用します。</p>
            <ul className="list-disc list-inside space-y-2 ml-4">
              <li>本サービスの提供・運営のため</li>
              <li>ユーザーからのお問い合わせに対応するため</li>
              <li>本サービスの改善・新機能の開発のため</li>
              <li>利用規約に違反したユーザーの特定のため</li>
              <li>メンテナンス、重要なお知らせなど必要に応じた連絡のため</li>
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">3. 個人情報の第三者提供</h2>
            <p>
              当社は、以下の場合を除き、ユーザーの同意なく個人情報を第三者に提供することはありません。
            </p>
            <ul className="list-disc list-inside space-y-2 ml-4 mt-2">
              <li>法令に基づく場合</li>
              <li>人の生命、身体または財産の保護のために必要がある場合</li>
              <li>公衆衛生の向上または児童の健全な育成の推進のために特に必要がある場合</li>
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">4. 個人情報の開示・訂正・削除</h2>
            <p>
              ユーザーは、当社に対して、個人情報の開示、訂正、削除を請求することができます。
              請求があった場合、当社は速やかに対応いたします。
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">5. プライバシーポリシーの変更</h2>
            <p>
              当社は、必要に応じて本ポリシーを変更することがあります。
              変更後のプライバシーポリシーは、本サービス上に掲載したときから効力を生じるものとします。
            </p>
          </section>

          <div className="mt-12 pt-8 border-t border-border">
            <a href="/" className="text-primary hover:underline">← トップページに戻る</a>
          </div>
        </div>
      </div>
    </div>
  );
}
