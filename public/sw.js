const CACHE_NAME = "musetter-v7";

const STATIC_ASSETS = [
  "/default-avatar-v3.png",
  "/logo.png",
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    }),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name)),
      );
    }),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  if (request.method !== "GET") {
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(request).catch(() => {
        return new Response(JSON.stringify({ error: "オフラインです" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
    return;
  }

  if (
    url.pathname.startsWith("/_next/static/") ||
    STATIC_ASSETS.includes(url.pathname) ||
    /\.(js|css|png|jpg|jpeg|gif|svg|ico|woff|woff2|apk)$/.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then(async (cachedResponse) => {
        if (cachedResponse) {
          fetch(request)
            .then((response) => {
              if (response.status === 200) {
                void caches.open(CACHE_NAME).then((cache) => {
                  void cache.put(request, response);
                });
              }
            })
            .catch(() => {});
          return cachedResponse;
        }
        try {
          const response = await fetch(request);
          if (response.status === 200) {
            const responseClone = response.clone();
            void caches.open(CACHE_NAME).then((cache) => {
              void cache.put(request, responseClone);
            });
          }
          return response;
        } catch {
          return new Response("", { status: 503 });
        }
      }),
    );
    return;
  }

  event.respondWith(fetch(request).catch(() => new Response("オフラインです", { status: 503 })));
});

self.addEventListener("push", (event) => {
  if (!event.data) return;

  const data = event.data.json();
  const options = {
    body: data.body || "",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    vibrate: [100, 50, 100],
    data: {
      url: data.url || "/",
    },
    actions: data.actions || [],
  };

  event.waitUntil(self.registration.showNotification(data.title || "Musetter", options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const rawUrl = event.notification.data?.url;
  let targetUrl = new URL("/notifications", self.location.origin).href;
  if (typeof rawUrl === "string" && rawUrl.startsWith("/") && !rawUrl.startsWith("//")) {
    try {
      const parsed = new URL(rawUrl, self.location.origin);
      if (parsed.origin === self.location.origin) {
        targetUrl = parsed.href;
      }
    } catch {}
  }

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url === targetUrl && "focus" in client) {
          return client.focus();
        }
      }
      return clients.openWindow?.(targetUrl);
    }),
  );
});
