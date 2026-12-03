/* YUMNAN service worker.
   Scope: /app/ only. Caches the static application shell and nothing else.
   Never caches: household or financial data, authentication responses, any cross-origin request,
   or any request carrying an Authorization header. Financial data is not available offline. */

const BUILD = 'v33';
const SHELL_CACHE = 'yumnan-shell-' + BUILD;

const SHELL_URLS = [
  '/app/',
  '/app/index.html',
  '/app/app.css',
  '/app/household.css',
  '/app/finance.css',
  '/app/tokens.css',
  '/app/theme-init.js',
  '/app/app.js',
  '/app/core.js',
  '/app/screens-money.js',
  '/app/screens-account.js',
  '/app/screens-onboarding.js',
  '/app/finance.js',
  '/app/moments.js',
  '/app/brand.js',
  '/app/daily.js',
  '/app/reference.js',
  '/app/format.js',
  '/app/households.js',
  '/app/households.css',
  '/app/plans.js',
  '/app/plans.css',
  '/app/screens-plans.js',
  '/app/ledger.js',
  '/app/screens-ledger.js',
  '/app/governance.js',
  '/app/screens-governance.js',
  '/app/data-control.js',
  '/app/screens-privacy.js',
  '/app/engagement.js',
  '/app/categories.js',
  '/app/declaration.js',
  '/app/statutory.js',
  '/app/income.js',
  '/app/income-screens.js',
  '/app/guidance-engine.js',
  '/app/savings-screens.js',
  '/app/requests.js',
  '/app/screens-requests.js',
  '/app/screens-engage.js',
  '/app/screens-moments.js',
  '/app/screens-circle.js',
  '/app/screens-daily.js',
  '/app/screens-households.js',
  '/app/forms-moments.js',
  '/app/engage.css',
  '/app/responsive.css',
  '/app/screens-household.js',
  '/app/screens-finance.js',
  '/app/screens-dashboard.js',
  '/app/forms-finance.js',
  '/app/screens-exchange.js',
  '/app/cloud.js',
  '/app/screens-cloud.js',
  '/app/vehicles.js',
  '/app/fuel.js',
  '/app/screens-vehicles.js',
  '/app/screens-fuel.js',
  '/app/gas.js',
  '/app/screens-gas.js',
  '/app/dashboard-cloud.js',
  '/app/screens-dashboard-cloud.js',
  '/app/vehicles.css',
  '/app/cloud-callback.html',
  '/app/cloud-callback.js',
  '/app/offline.html',
  '/app/manifest.webmanifest',
  '/app/icons/icon-192.png',
  '/app/icons/icon-512.png',
  '/app/icons/icon-maskable-512.png',
  '/Asset/YUMNAN-logo-2.0.png',
  '/fonts/fraunces-latin-normal.woff2',
  '/fonts/fraunces-latin-italic.woff2',
  '/fonts/manrope-latin.woff2'
];

self.addEventListener('install', (event) => {
  // Do not call skipWaiting here: the page asks the user before switching versions.
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('yumnan-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isShellRequest(url) {
  return url.pathname.startsWith('/app/') || SHELL_URLS.includes(url.pathname);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Only GET, same origin, and only shell paths. Everything else goes to the network untouched.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.headers.has('Authorization')) return;
  if (!isShellRequest(url)) return;

  if (request.mode === 'navigate') {
    // Network first for the app document so updates arrive; cached shell when offline.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/app/index.html', copy));
          }
          return response;
        })
        .catch(() =>
          caches.match('/app/index.html').then((hit) => hit || caches.match('/app/offline.html'))
        )
    );
    return;
  }

  // Application code (HTML shell, JavaScript, CSS): network first, so a new release is
  // used as soon as the device is online. The cached copy is used only when offline.
  var path = url.pathname;
  var isCode = path === "/app/" || path === "/app/index.html" || path === "/app/app.js" ||
               path === "/app/tokens.css" || path === "/app/theme-init.js" ||
               path === "/app/core.js" || path === "/app/screens-money.js" || path === "/app/screens-account.js" || path === "/app/screens-household.js" || path === "/app/screens-exchange.js" || path === "/app/finance.js" || path === "/app/screens-finance.js" || path === "/app/screens-dashboard.js" || path === "/app/forms-finance.js" ||
               path === "/app/app.css" || path === "/app/household.css" || path === "/app/finance.css" || path === "/app/engage.css" || path === "/app/responsive.css" || path === "/app/moments.js" || path === "/app/brand.js" || path === "/app/daily.js" || path === "/app/reference.js" || path === "/app/format.js" || path === "/app/households.js" || path === "/app/households.css" || path === "/app/plans.js" || path === "/app/plans.css" || path === "/app/screens-plans.js" || path === "/app/ledger.js" || path === "/app/screens-ledger.js" || path === "/app/governance.js" || path === "/app/screens-governance.js" || path === "/app/data-control.js" || path === "/app/screens-privacy.js" || path === "/app/engagement.js" || path === "/app/screens-engage.js" || path === "/app/screens-households.js" || path === "/app/screens-moments.js" || path === "/app/screens-circle.js" || path === "/app/screens-daily.js" || path === "/app/screens-onboarding.js" || path === "/app/forms-moments.js" || path === "/app/cloud.js" || path === "/app/screens-cloud.js" || path === "/app/vehicles.js" || path === "/app/fuel.js" || path === "/app/screens-vehicles.js" || path === "/app/screens-fuel.js" || path === "/app/gas.js" || path === "/app/screens-gas.js" || path === "/app/dashboard-cloud.js" || path === "/app/screens-dashboard-cloud.js" || path === "/app/vehicles.css" || path === "/app/cloud-callback.html" || path === "/app/cloud-callback.js" || path === "/app/offline.html" || path === "/app/manifest.webmanifest";
  if (isCode) {
    event.respondWith(
      fetch(request).then(function (response) {
        if (response.ok) {
          var copy = response.clone();
          caches.open(SHELL_CACHE).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      }).catch(function () { return caches.match(request); })
    );
    return;
  }

  // Fonts, logo and icons: cache first. Their file names change when they change.
  event.respondWith(
    caches.match(request).then(function (hit) { return hit || fetch(request); })
  );
});
