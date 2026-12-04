/* Service Worker — Nothing2say's Blog PWA
 * 作用：离线支持。首次在线浏览后，页面与静态资源会被缓存，断网时仍可阅读。
 * 每次重新部署时，请把 CACHE_VERSION 加一（如 v1 -> v2），以强制刷新旧缓存。
 */
const CACHE_VERSION = 'v2';
const SHELL_CACHE = 'shell-' + CACHE_VERSION;
const PAGE_CACHE = 'pages-' + CACHE_VERSION;

// 应用外壳：安装时预缓存（站点部署在根路径，故以 / 开头）
const PRECACHE = [
  '/',
  '/manifest.json',
  '/favicon.ico',
  '/avatar-pixel.png',
  '/css/fan.css',
  '/css/thirdparty/jquery.mCustomScrollbar.min.css',
  '/js/thirdparty/jquery-3.3.1.min.js',
  '/js/thirdparty/velocity.min.js',
  '/js/thirdparty/jquery.mCustomScrollbar.concat.min.js',
  '/js/fan.js',
  '/js/canvas_bg.js',
  '/js/utils.js',
  '/js/scroll.js',
  '/js/sidebar.js',
  '/js/copy.js',
  '/js/music.js',
  '/js/stats.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      // 逐项缓存，单个失败不影响整体（避免某个资源 404 导致预缓存全部失败）
      .then((cache) => Promise.all(PRECACHE.map((u) => cache.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => /^(shell|pages)-/.test(key))
          .filter((key) => key !== SHELL_CACHE && key !== PAGE_CACHE)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // 只处理 GET 请求
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 只拦截同源请求；第三方 CDN / 统计 / 搜索等直接放行（离线时这些功能自然不可用）
  if (url.origin !== self.location.origin) return;

  // 音频等大文件不缓存，交给浏览器正常请求
  if (url.pathname.startsWith('/music/')) return;

  // 页面（导航请求）：网络优先，断网时回退到缓存（没有则回退到缓存的首页）
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(PAGE_CACHE).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match('/'))
        )
    );
    return;
  }

  // 静态资源：缓存优先（stale-while-revalidate，秒开并在后台更新）
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
