export default function CookiesPage() {
  return (
    <div className="min-h-screen bg-black text-white p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-4xl font-bold mb-8">Cookieの使用について</h1>
        
        <div className="space-y-6 text-gray-300">
          <section>
            <h2 className="text-2xl font-bold text-white mb-4">1. Cookieとは</h2>
            <p>
              Cookieとは、ウェブサイトを訪問した際に、ブラウザに保存される小さなテキストファイルです。
              Cookieを使用することで、ウェブサイトはユーザーの設定や行動を記憶し、より良いサービスを提供することができます。
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">2. 当サービスでのCookieの使用目的</h2>
            <p className="mb-2">当サービスでは、以下の目的でCookieを使用しています。</p>
            <ul className="list-disc list-inside space-y-2 ml-4">
              <li>ログイン状態の維持</li>
              <li>ユーザー設定の保存</li>
              <li>サービスの利用状況の分析</li>
              <li>セキュリティの向上</li>
              <li>サービスの改善</li>
            </ul>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">3. 使用するCookieの種類</h2>
            
            <div className="space-y-4">
              <div>
                <h3 className="text-xl font-bold text-white mb-2">必須Cookie</h3>
                <p>
                  サービスの基本的な機能を提供するために必須なCookieです。
                  これらのCookieを無効にすると、サービスの一部機能が正常に動作しない場合があります。
                </p>
              </div>

              <div>
                <h3 className="text-xl font-bold text-white mb-2">機能性Cookie</h3>
                <p>
                  ユーザーの設定や選択を記憶し、よりパーソナライズされた体験を提供するためのCookieです。
                </p>
              </div>

              <div>
                <h3 className="text-xl font-bold text-white mb-2">分析Cookie</h3>
                <p>
                  サービスの利用状況を分析し、改善するために使用するCookieです。
                  これらの情報は匿名で収集され、個人を特定することはできません。
                </p>
              </div>
            </div>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">4. Cookieの管理</h2>
            <p>
              ブラウザの設定により、Cookieの受け入れを拒否したり、Cookieを削除したりすることができます。
              ただし、Cookieを無効にした場合、本サービスの一部機能が利用できなくなる可能性があります。
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">5. 第三者によるCookie</h2>
            <p>
              当サービスでは、サービスの改善や分析のために、第三者のサービス（Google Analytics等）を利用する場合があります。
              これらの第三者サービスも独自のCookieを使用することがあります。
            </p>
          </section>

          <section>
            <h2 className="text-2xl font-bold text-white mb-4">6. ポリシーの変更</h2>
            <p>
              当社は、必要に応じて本ポリシーを変更することがあります。
              変更後のポリシーは、本サービス上に掲載したときから効力を生じるものとします。
            </p>
          </section>

          <div className="mt-12 pt-8 border-t border-gray-700">
            <a href="/" className="text-blue-400 hover:underline">← トップページに戻る</a>
          </div>
        </div>
      </div>
    </div>
  );
}
