/**
 * Musetter Service Worker
 * オフライン対応とプッシュ通知
 */

const CACHE_NAME = 'musetter-v6';

// HTML（ページ）はここに入れない。入れると cache-first になり、
// デプロイ後も古いアプリシェル（古いJSチャンク参照）を配ってしまい
// 画面が壊れる。ページは常にネットワーク優先で扱う。
const STATIC_ASSETS = [
  '/default-avatar-v2.png',
  '/logo.png',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
];

// インストール時にキャッシュ
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

// アクティベート時に古いキャッシュを削除
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })
  );
  self.clients.claim();
});

// フェッチ時のキャッシュ戦略
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // 外部オリジンのリクエストはスキップ（CORS問題を回避）
  if (url.origin !== self.location.origin) {
    return;
  }

  // POST/PUT/DELETE/PATCHリクエストはService Workerを通さない（キャッシュ不可）
  if (request.method !== 'GET') {
    return;
  }

  // APIリクエストはネットワークのみ（キャッシュしない）
  //
  // 以前は GET 200 をすべて CacheStorage に保存していたが、キャッシュは
  // オリジン単位でユーザーと無関係に共有される。そのためログアウト後や
  // 同一ブラウザの別アカウントがオフライン時に、前のユーザーの /api/
  // レスポンス（通知・DM・設定など）を受け取れてしまう。
  // API は常にネットワークへ取りに行き、失敗時はキャッシュを返さず 503 にする。
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request).catch(() => {
        return new Response(JSON.stringify({ error: 'オフラインです' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        });
      })
    );
    return;
  }

  // 静的アセットとビルド成果物のみキャッシュ優先
  // （ページHTMLはここに含めない＝常に最新を取りに行く）
  if (
    url.pathname.startsWith('/_next/static/') ||
    STATIC_ASSETS.includes(url.pathname) ||
    /\.(js|css|png|jpg|jpeg|gif|svg|ico|woff|woff2|apk)$/.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then(async (cachedResponse) => {
        if (cachedResponse) {
          // バックグラウンドで更新
          fetch(request).then((response) => {
            if (response.status === 200) {
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(request, response);
              });
            }
          }).catch(() => {}); // エラーは無視
          return cachedResponse;
        }
        try {
          const response = await fetch(request);
          if (response.status === 200) {
            const responseClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, responseClone);
            });
          }
          return response;
        } catch {
          // オフラインでキャッシュもない場合
          return new Response('', { status: 503 });
        }
      })
    );
    return;
  }

  // 注: POST/PUT/DELETE/PATCHは上で早期リターン済み

  // その他（ページHTML・RSCなど）はネットワークのみ。
  // CacheStorage はログイン中ユーザーと無関係に共有されるため、
  // HTML をキャッシュするとログアウト後や別アカウントに前ユーザーの
  // 画面が返る。ページはキャッシュせず、オフライン時は503にする。
  event.respondWith(
    fetch(request).catch(() => new Response('オフラインです', { status: 503 }))
  );
});

// プッシュ通知の受信
self.addEventListener('push', (event) => {
  if (!event.data) return;

  const data = event.data.json();
  const options = {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    vibrate: [100, 50, 100],
    data: {
      url: data.url || '/',
    },
    actions: data.actions || [],
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'Musetter', options)
  );
});

// 通知クリック時の処理
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawUrl = event.notification.data?.url;
  let targetUrl = new URL('/notifications', self.location.origin).href;
  if (typeof rawUrl === 'string' && rawUrl.startsWith('/') && !rawUrl.startsWith('//')) {
    try {
      const parsed = new URL(rawUrl, self.location.origin);
      if (parsed.origin === self.location.origin) {
        targetUrl = parsed.href;
      }
    } catch {
      // 不正なURLは通知一覧へフォールバック
    }
  }

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // 既存のウィンドウがあればフォーカス
      for (const client of clientList) {
        if (client.url === targetUrl && 'focus' in client) {
          return client.focus();
        }
      }
      // なければ新しいウィンドウを開く
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

// 注: バックグラウンド同期（sync-posts）は削除した。
// 旧 syncPosts() は /pending-posts というキャッシュを読んでいたが、それを
// 書き込むコードはアプリ側に存在せず（完全なデッドコード）、さらに
// Service Worker には document が無いため document.cookie 参照は
// 実行されれば ReferenceError になる。オフライン投稿の再送は
// クライアント側（オンライン復帰時）で行う。
